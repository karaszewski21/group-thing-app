## API Design

### RESTful Principles
Use resource-based URLs with appropriate HTTP methods (GET, POST, PUT, PATCH, DELETE).

### Consistent Naming
Use lowercase, hyphenated or underscored names consistently across endpoints.

### Versioning
Implement versioning (URL path or headers) to manage breaking changes.

### Plural Nouns
Use plural nouns for resources (`/users`, `/products`).

### Limited Nesting
Keep URL nesting to 2-3 levels maximum for readability.

### Query Parameters
Use query parameters for filtering, sorting, and pagination.

### Proper Status Codes
Return appropriate HTTP status codes (200, 201, 400, 404, 500).

### Rate Limit Headers
Include rate limit information in response headers.

### Storage-Derived URLs Built in the Service Layer
A response that carries storage-derived URLs (renditions such as `w1600.webp`/`w400.webp` via `ObjectStorage.public_url`) is built in the service/queries layer by a function that takes the storage dependency, not by `Response.model_validate(orm)` with `from_attributes` in the router. `get_storage()` may return `None`; the builder then returns `null` URLs instead of failing. The router passes `storage` from its dependency into the service call. Examples: `app/settings/service.py::settings_response`, `app/scenes/queries.py::scene_response`/`scene_response_from_row`.
```python
def scene_response(template: SceneTemplate, storage: ObjectStorage | None) -> SceneResponse: ...
```
