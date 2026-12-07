import type {
  BackupInfo,
  Collection,
  Dashboard,
  Draft,
  MetadataPreview,
  Project,
  RefreshPreview,
  RelatedItem,
  ResourceDetail,
  ResourcePage,
  ResourceSummary,
  DictionaryDetail,
  DictionarySummary,
  NoteDetail,
  NoteSummary,
  GraphData,
  GraphEdge,
  ResourceKnowledge,
  SearchHit,
  TagItem,
} from "@/types"

export class ApiError extends Error {
  status: number
  code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers)
  if (init?.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json")
  }
  const response = await fetch(path, { ...init, headers })
  if (response.status === 204) return undefined as T
  const text = await response.text()
  let payload: { error?: { message?: string; code?: string } } | null = null
  if (text) {
    try {
      payload = JSON.parse(text) as { error?: { message?: string; code?: string } }
    } catch {
      throw new ApiError(response.status, "invalid_response", "The API returned a response that was not JSON.")
    }
  }
  if (!response.ok) {
    const message = payload?.error?.message ?? response.statusText
    const code = payload?.error?.code ?? "error"
    throw new ApiError(response.status, code, message)
  }
  return payload as T
}

export const api = {
  uploadNoteImage: (file: File) => {
    const body = new FormData()
    body.append("file", file)
    return request<{ url: string; filename: string }>("/api/note-images", { method: "POST", body })
  },
  health: () => request<{ status: string; library_roots: string[] }>("/api/health"),
  dashboard: () => request<Dashboard>("/api/dashboard"),
  resources: (params: Record<string, string | number | undefined>) => {
    const query = new URLSearchParams()
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== "") query.set(key, String(value))
    }
    const suffix = query.size ? `?${query}` : ""
    return request<ResourcePage>(`/api/resources${suffix}`)
  },
  resource: (id: string) => request<ResourceDetail>(`/api/resources/${id}`),
  createResource: (body: Record<string, unknown>) =>
    request<ResourceDetail>("/api/resources", { method: "POST", body: JSON.stringify(body) }),
  updateResource: (id: string, body: Record<string, unknown>) =>
    request<ResourceDetail>(`/api/resources/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteResource: (id: string) => request<void>(`/api/resources/${id}`, { method: "DELETE" }),
  touch: (id: string) => request<ResourceSummary>(`/api/resources/${id}/touch`, { method: "POST" }),
  related: (id: string) => request<RelatedItem[]>(`/api/resources/${id}/related`),
  lookup: (body: { doi?: string; url?: string }) =>
    request<MetadataPreview>("/api/metadata/lookup", { method: "POST", body: JSON.stringify(body) }),
  inspectPdf: (file: File) => {
    const body = new FormData()
    body.set("file", file)
    return request<MetadataPreview>("/api/metadata/pdf", { method: "POST", body })
  },
  inspectPath: (path: string) =>
    request<MetadataPreview>("/api/metadata/path", { method: "POST", body: JSON.stringify({ path }) }),
  pickFile: () => request<{ path: string | null }>("/api/files/pick", { method: "POST" }),
  refreshMetadata: (id: string) =>
    request<RefreshPreview>(`/api/resources/${id}/metadata/preview`, { method: "POST" }),
  applyMetadata: (id: string, body: { fields: string[]; draft: Draft; field_origins: Record<string, string> }) =>
    request<ResourceDetail>(`/api/resources/${id}/metadata/apply`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  uploadAttachment: (id: string, file: File) => {
    const body = new FormData()
    body.set("file", file)
    return request(`/api/resources/${id}/attachments`, { method: "POST", body })
  },
  registerAttachment: (resourceId: string, path: string) =>
    request("/api/attachments/register", {
      method: "POST",
      body: JSON.stringify({ resource_id: resourceId, path }),
    }),
  relink: (id: string, path: string) =>
    request(`/api/attachments/${id}/relink`, { method: "POST", body: JSON.stringify({ path }) }),
  deleteAttachment: (id: string) => request<void>(`/api/attachments/${id}`, { method: "DELETE" }),
  openAttachment: (id: string) => request(`/api/attachments/${id}/open`, { method: "POST" }),
  collections: () => request<Collection[]>("/api/collections"),
  createCollection: (body: { name: string; description?: string; parent_id?: string | null }) =>
    request<Collection>("/api/collections", { method: "POST", body: JSON.stringify(body) }),
  updateCollection: (id: string, body: Record<string, unknown>) =>
    request<Collection>(`/api/collections/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteCollection: (id: string) => request<void>(`/api/collections/${id}`, { method: "DELETE" }),
  reorderCollections: (parentId: string | null, orderedIds: string[]) =>
    request<void>("/api/collections/reorder", {
      method: "POST",
      body: JSON.stringify({ parent_id: parentId, ordered_ids: orderedIds }),
    }),
  membership: (body: {
    resource_id: string
    to_collection_id: string
    from_collection_id?: string | null
    mode: "add" | "move"
  }) => request<void>("/api/collections/membership", { method: "POST", body: JSON.stringify(body) }),
  removeMembership: (collectionId: string, resourceId: string) =>
    request<void>(`/api/collections/${collectionId}/resources/${resourceId}`, { method: "DELETE" }),
  tags: () => request<TagItem[]>("/api/tags"),
  createTag: (name: string) =>
    request<TagItem>("/api/tags", { method: "POST", body: JSON.stringify({ name }) }),
  projects: () => request<Project[]>("/api/projects"),
  createProject: (body: { name: string; description?: string; status?: string }) =>
    request<Project>("/api/projects", { method: "POST", body: JSON.stringify(body) }),
  updateProject: (id: string, body: Record<string, unknown>) =>
    request<Project>(`/api/projects/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteProject: (id: string) => request<void>(`/api/projects/${id}`, { method: "DELETE" }),
  addProjectResource: (projectId: string, resourceId: string) =>
    request<void>(`/api/projects/${projectId}/resources/${resourceId}`, { method: "POST" }),
  removeProjectResource: (projectId: string, resourceId: string) =>
    request<void>(`/api/projects/${projectId}/resources/${resourceId}`, { method: "DELETE" }),
  search: (q: string, type?: string) =>
    request<{ query: string; items: SearchHit[] }>(
      `/api/search?q=${encodeURIComponent(q)}${type && type !== "all" ? `&type=${encodeURIComponent(type)}` : ""}`,
    ),
  notes: (params: Record<string, string | number | boolean | undefined>) => {
    const query = new URLSearchParams()
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== "") query.set(key, String(value))
    }
    return request<{ items: NoteSummary[]; total: number }>(`/api/notes?${query}`)
  },
  note: (id: string) => request<NoteDetail>(`/api/notes/${id}`),
  createNote: (body: Record<string, unknown>) =>
    request<NoteDetail>("/api/notes", { method: "POST", body: JSON.stringify(body) }),
  updateNote: (id: string, body: Record<string, unknown>) =>
    request<NoteDetail>(`/api/notes/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteNote: (id: string) => request<void>(`/api/notes/${id}`, { method: "DELETE" }),
  dictionary: (params: Record<string, string | number | undefined> = {}) => {
    const query = new URLSearchParams()
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== "") query.set(key, String(value))
    }
    return request<{ items: DictionarySummary[]; total: number }>(`/api/dictionary?${query}`)
  },
  dictionaryCategories: () => request<string[]>("/api/dictionary/categories"),
  term: (id: string) => request<DictionaryDetail>(`/api/dictionary/${id}`),
  createTerm: (body: Record<string, unknown>) =>
    request<DictionaryDetail>("/api/dictionary", { method: "POST", body: JSON.stringify(body) }),
  updateTerm: (id: string, body: Record<string, unknown>) =>
    request<DictionaryDetail>(`/api/dictionary/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteTerm: (id: string) => request<void>(`/api/dictionary/${id}`, { method: "DELETE" }),
  resourceKnowledge: (id: string) => request<ResourceKnowledge>(`/api/resources/${id}/knowledge`),
  graph: (params: Record<string, string | number | undefined> = {}) => {
    const query = new URLSearchParams()
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== "") query.set(key, String(value))
    }
    return request<GraphData>(`/api/graph?${query}`)
  },
  createEdge: (body: Record<string, unknown>) =>
    request<GraphEdge>("/api/graph/edges", { method: "POST", body: JSON.stringify(body) }),
  updateEdge: (id: string, body: Record<string, unknown>) =>
    request<GraphEdge>(`/api/graph/edges/${encodeURI(id)}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteEdge: (id: string) => request<void>(`/api/graph/edges/${encodeURI(id)}`, { method: "DELETE" }),
  backup: () => request<BackupInfo>("/api/maintenance/backup", { method: "POST" }),
}
