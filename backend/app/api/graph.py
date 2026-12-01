from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.schemas import GraphEdge, GraphEdgeIn, GraphEdgeUpdate, GraphOut
from app.services.graph import NODE_TYPES, GraphService

router = APIRouter(prefix="/api")


def get_db(request: Request):
    session = request.app.state.session_factory()
    try:
        yield session
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


def service(db: Session = Depends(get_db)) -> GraphService:
    return GraphService(db)


@router.get("/graph", response_model=GraphOut)
def read_graph(
    node_types: str | None = None,
    relation_types: str | None = None,
    collection_id: str | None = None,
    project_id: str | None = None,
    tag_id: str | None = None,
    year_from: int | None = None,
    year_to: int | None = None,
    focus_type: str | None = None,
    focus_id: str | None = None,
    depth: int | None = None,
    q: str | None = None,
    graph: GraphService = Depends(service),
) -> GraphOut:
    types = _split(node_types)
    if types is not None:
        types &= set(NODE_TYPES)
    return graph.graph(
        node_types=types,
        relation_types=_split(relation_types),
        collection_id=collection_id,
        project_id=project_id,
        tag_id=tag_id,
        year_from=year_from,
        year_to=year_to,
        focus_type=focus_type,
        focus_id=focus_id,
        depth=depth,
        q=q,
    )


@router.post("/graph/edges", response_model=GraphEdge)
def create_edge(payload: GraphEdgeIn, graph: GraphService = Depends(service)) -> GraphEdge:
    return graph.create_edge(payload)


@router.patch("/graph/edges/{edge_id:path}", response_model=GraphEdge)
def update_edge(edge_id: str, payload: GraphEdgeUpdate, graph: GraphService = Depends(service)) -> GraphEdge:
    return graph.update_edge(edge_id, payload)


@router.delete("/graph/edges/{edge_id:path}", status_code=204)
def delete_edge(edge_id: str, graph: GraphService = Depends(service)) -> None:
    graph.delete_edge(edge_id)


def _split(value: str | None) -> set[str] | None:
    if value is None or not value.strip():
        return None
    return {part.strip() for part in value.split(",") if part.strip()}
