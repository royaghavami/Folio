from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.models import Collection, Project, Resource, ResourceAuthor, ResourceTag, Tag
from app.schemas import DashboardCounts, DashboardOut, DashboardProgress
from app.serialize import project_out, summary

_OPTIONS = (
    selectinload(Resource.authorships).selectinload(ResourceAuthor.author),
    selectinload(Resource.tag_links).selectinload(ResourceTag.tag),
)


def build_dashboard(session: Session) -> DashboardOut:
    def count_where(status: str | None = None) -> int:
        stmt = select(func.count()).select_from(Resource)
        if status:
            stmt = stmt.where(Resource.reading_status == status)
        return session.scalar(stmt) or 0

    def take(statement):  # type: ignore[no-untyped-def]
        rows = session.scalars(statement.options(*_OPTIONS).limit(6)).all()
        return [summary(row) for row in rows]

    reading_progress = session.scalars(
        select(Resource.reading_progress).where(Resource.reading_status == "reading")
    ).all()
    mean = round(sum(reading_progress) / len(reading_progress)) if reading_progress else 0
    projects = session.scalars(
        select(Project)
        .where(Project.status == "active")
        .options(selectinload(Project.resources))
        .order_by(Project.updated_at.desc())
        .limit(6)
    ).all()
    return DashboardOut(
        counts=DashboardCounts(
            resources=count_where(),
            to_read=count_where("to_read"),
            reading=count_where("reading"),
            read=count_where("read"),
            collections=session.scalar(select(func.count()).select_from(Collection)) or 0,
            tags=session.scalar(select(func.count()).select_from(Tag)) or 0,
            projects=session.scalar(select(func.count()).select_from(Project)) or 0,
        ),
        progress=DashboardProgress(
            reading_count=len(reading_progress),
            mean_progress=mean,
            finished=count_where("read"),
            queue=count_where("to_read"),
        ),
        to_read=take(select(Resource).where(Resource.reading_status == "to_read").order_by(Resource.date_added.desc())),
        reading=take(
            select(Resource).where(Resource.reading_status == "reading").order_by(Resource.date_modified.desc())
        ),
        recent=take(select(Resource).order_by(Resource.date_added.desc())),
        recent_accessed=take(
            select(Resource)
            .where(Resource.last_accessed_at.is_not(None))
            .order_by(Resource.last_accessed_at.desc())
        ),
        projects=[project_out(project) for project in projects],
    )
