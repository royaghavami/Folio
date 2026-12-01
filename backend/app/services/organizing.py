from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.errors import AppError
from app.models import Collection, CollectionResource, Project, ProjectResource, Resource, ResourceTag, Tag
from app.models.tables import utcnow
from app.schemas import CollectionIn, CollectionUpdate, MembershipChange, ProjectIn, ProjectUpdate, ReorderCollections, TagIn
from app.services.indexing import reindex_resource
from app.services.knowledge import detach_target
from app.textutil import normalize_text


class OrganizationService:
    def __init__(self, session: Session) -> None:
        self.session = session

    def list_collections(self) -> list[Collection]:
        return list(
            self.session.scalars(
                select(Collection)
                .options(selectinload(Collection.resources))
                .order_by(Collection.position, Collection.name)
            ).all()
        )

    def create_collection(self, payload: CollectionIn) -> Collection:
        if payload.parent_id:
            self._require_collection(payload.parent_id)
        position = self.session.scalar(
            select(func.coalesce(func.max(Collection.position), -1)).where(
                Collection.parent_id == payload.parent_id if payload.parent_id else Collection.parent_id.is_(None)
            )
        )
        collection = Collection(
            name=payload.name.strip(),
            description=_blank(payload.description),
            parent_id=payload.parent_id,
            position=(position or 0) + 1,
        )
        self.session.add(collection)
        self.session.commit()
        self.session.refresh(collection)
        return collection

    def update_collection(self, collection_id: str, payload: CollectionUpdate) -> Collection:
        collection = self._require_collection(collection_id)
        data = payload.model_dump(exclude_unset=True)
        renamed = False
        if "name" in data and data["name"] is not None:
            collection.name = data["name"].strip()
            renamed = True
        if "description" in data:
            collection.description = _blank(data["description"])
        if "parent_id" in data:
            new_parent = data["parent_id"]
            if new_parent == collection.id:
                raise AppError("A collection cannot contain itself.", status_code=400, code="cycle")
            if new_parent:
                self._require_collection(new_parent)
                self._assert_no_cycle(collection.id, new_parent)
            collection.parent_id = new_parent
        collection.updated_at = utcnow()
        resource_ids = self._tree_resource_ids(collection.id) if renamed else []
        self.session.flush()
        self._reindex_many(resource_ids)
        self.session.commit()
        self.session.refresh(collection)
        return collection

    def delete_collection(self, collection_id: str) -> None:
        self._require_collection(collection_id)
        resource_ids = self._tree_resource_ids(collection_id)
        self.session.delete(self._require_collection(collection_id))
        self.session.flush()
        self._reindex_many(resource_ids)
        self.session.commit()

    def reorder(self, payload: ReorderCollections) -> None:
        rows = list(
            self.session.scalars(
                select(Collection).where(
                    Collection.parent_id == payload.parent_id
                    if payload.parent_id
                    else Collection.parent_id.is_(None)
                )
            ).all()
        )
        by_id = {row.id: row for row in rows}
        if set(payload.ordered_ids) != set(by_id):
            raise AppError(
                "Reorder the collections that share the same parent, and include each of them once.",
                status_code=400,
                code="bad_order",
            )
        for index, collection_id in enumerate(payload.ordered_ids):
            by_id[collection_id].position = index
        self.session.commit()

    def change_membership(self, payload: MembershipChange) -> None:
        resource = self.session.get(Resource, payload.resource_id)
        if resource is None:
            raise AppError("That resource is not in the library.", status_code=404, code="not_found")
        self._require_collection(payload.to_collection_id)
        if payload.mode == "move":
            if not payload.from_collection_id:
                raise AppError("A move needs the collection you are moving from.", status_code=400, code="missing_source")
            self._require_collection(payload.from_collection_id)
            existing = self.session.get(
                CollectionResource, (payload.from_collection_id, payload.resource_id)
            )
            if existing is not None and payload.from_collection_id != payload.to_collection_id:
                self.session.delete(existing)
        already = self.session.get(CollectionResource, (payload.to_collection_id, payload.resource_id))
        if already is None:
            self.session.add(
                CollectionResource(
                    collection_id=payload.to_collection_id,
                    resource_id=payload.resource_id,
                )
            )
        self.session.flush()
        self._reindex(payload.resource_id)
        self.session.commit()

    def remove_membership(self, collection_id: str, resource_id: str) -> None:
        row = self.session.get(CollectionResource, (collection_id, resource_id))
        if row is not None:
            self.session.delete(row)
            self.session.flush()
            self._reindex(resource_id)
            self.session.commit()

    def list_tags(self) -> list[tuple[Tag, int]]:
        rows = self.session.execute(
            select(Tag, func.count(ResourceTag.resource_id))
            .outerjoin(ResourceTag, ResourceTag.tag_id == Tag.id)
            .group_by(Tag.id)
            .order_by(Tag.normalized_name)
        ).all()
        return [(tag, count) for tag, count in rows]

    def create_tag(self, payload: TagIn) -> Tag:
        normalized = normalize_text(payload.name)
        if not normalized:
            raise AppError("Tag name is empty.", status_code=400, code="invalid")
        existing = self.session.scalar(select(Tag).where(Tag.normalized_name == normalized))
        if existing is not None:
            return existing
        tag = Tag(name=payload.name.strip(), normalized_name=normalized, color=payload.color)
        self.session.add(tag)
        self.session.commit()
        self.session.refresh(tag)
        return tag

    def delete_tag(self, tag_id: str) -> None:
        tag = self.session.get(Tag, tag_id)
        if tag is None:
            raise AppError("That tag does not exist.", status_code=404, code="not_found")
        resource_ids = list(
            self.session.scalars(select(ResourceTag.resource_id).where(ResourceTag.tag_id == tag_id)).all()
        )
        self.session.delete(tag)
        self.session.flush()
        self._reindex_many(resource_ids)
        self.session.commit()

    def list_projects(self) -> list[Project]:
        return list(
            self.session.scalars(
                select(Project).options(selectinload(Project.resources)).order_by(Project.updated_at.desc())
            ).all()
        )

    def create_project(self, payload: ProjectIn) -> Project:
        project = Project(
            name=payload.name.strip(),
            description=_blank(payload.description),
            status=payload.status,
        )
        self.session.add(project)
        self.session.commit()
        self.session.refresh(project)
        return project

    def update_project(self, project_id: str, payload: ProjectUpdate) -> Project:
        project = self._require_project(project_id)
        data = payload.model_dump(exclude_unset=True)
        renamed = False
        if "name" in data and data["name"] is not None:
            project.name = data["name"].strip()
            renamed = True
        if "description" in data:
            project.description = _blank(data["description"])
        if "status" in data and data["status"] is not None:
            project.status = data["status"]
        project.updated_at = utcnow()
        resource_ids = []
        if renamed:
            resource_ids = list(
                self.session.scalars(
                    select(ProjectResource.resource_id).where(ProjectResource.project_id == project.id)
                ).all()
            )
        self.session.flush()
        self._reindex_many(resource_ids)
        self.session.commit()
        self.session.refresh(project)
        return project

    def delete_project(self, project_id: str) -> None:
        project = self._require_project(project_id)
        resource_ids = list(
            self.session.scalars(
                select(ProjectResource.resource_id).where(ProjectResource.project_id == project.id)
            ).all()
        )
        detach_target(self.session, "project", project.id)
        from app.services.graph import purge_relationships

        purge_relationships(self.session, "project", project.id)
        self.session.delete(project)
        self.session.flush()
        self._reindex_many(resource_ids)
        self.session.commit()

    def add_project_resource(self, project_id: str, resource_id: str) -> None:
        self._require_project(project_id)
        if self.session.get(Resource, resource_id) is None:
            raise AppError("That resource is not in the library.", status_code=404, code="not_found")
        if self.session.get(ProjectResource, (project_id, resource_id)) is None:
            self.session.add(ProjectResource(project_id=project_id, resource_id=resource_id))
            self.session.flush()
            self._reindex(resource_id)
            self.session.commit()

    def remove_project_resource(self, project_id: str, resource_id: str) -> None:
        row = self.session.get(ProjectResource, (project_id, resource_id))
        if row is not None:
            self.session.delete(row)
            self.session.flush()
            self._reindex(resource_id)
            self.session.commit()

    def _tree_resource_ids(self, collection_id: str) -> list[str]:
        ids = list(
            self.session.scalars(
                select(CollectionResource.resource_id).where(CollectionResource.collection_id == collection_id)
            ).all()
        )
        child_ids = self.session.scalars(select(Collection.id).where(Collection.parent_id == collection_id)).all()
        for child_id in child_ids:
            ids.extend(self._tree_resource_ids(child_id))
        return ids

    def _reindex_many(self, resource_ids: list[str]) -> None:
        for resource_id in dict.fromkeys(resource_ids):
            self._reindex(resource_id)

    def _reindex(self, resource_id: str) -> None:
        resource = self.session.get(Resource, resource_id)
        if resource is None:
            return
        self.session.refresh(resource)
        # Load relationships used by the index.
        _ = list(resource.authorships)
        _ = list(resource.keywords)
        _ = list(resource.tag_links)
        _ = list(resource.attachments)
        _ = list(resource.collection_links)
        _ = list(resource.project_links)
        reindex_resource(self.session, resource)

    def _require_collection(self, collection_id: str) -> Collection:
        collection = self.session.get(Collection, collection_id)
        if collection is None:
            raise AppError("That collection does not exist.", status_code=404, code="not_found")
        return collection

    def _require_project(self, project_id: str) -> Project:
        project = self.session.get(Project, project_id)
        if project is None:
            raise AppError("That project does not exist.", status_code=404, code="not_found")
        return project

    def _assert_no_cycle(self, collection_id: str, parent_id: str) -> None:
        current = parent_id
        seen: set[str] = set()
        while current:
            if current == collection_id or current in seen:
                raise AppError("A collection cannot contain itself.", status_code=400, code="cycle")
            seen.add(current)
            parent = self.session.get(Collection, current)
            if parent is None:
                break
            current = parent.parent_id


def _blank(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None
