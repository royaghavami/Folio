import base64
import zipfile

from app.services.backup import create_backup


PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=")


def test_image_upload_survives_note_create_edit_and_backup(client, settings):
    uploaded = client.post("/api/note-images", files={"file": ("figure.png", PNG, "image/png")})
    assert uploaded.status_code == 200, uploaded.text
    url = uploaded.json()["url"]
    body = f"![A figure]({url})"
    note = client.post("/api/notes", json={"title": "Illustrated note", "body": body}).json()
    response = client.get(url)
    assert response.status_code == 200
    assert response.content == PNG
    assert response.headers["content-type"] == "image/png"
    assert client.get(f"/api/notes/{note['id']}").json()["body"] == body
    assert client.patch(f"/api/notes/{note['id']}", json={"body": f"Updated\n\n{body}"}).status_code == 200
    assert client.get(url).content == PNG
    # Reusing a figure does not create another stored copy.
    assert client.post("/api/note-images", files={"file": ("copy.png", PNG)}).json()["url"] == url
    with zipfile.ZipFile(create_backup(settings)) as archive:
        assert archive.read(f"storage/note-images/{url.rsplit('/', 1)[1]}") == PNG


def test_rejects_non_images_corruption_and_oversized_files(client, settings):
    for payload in (b"<svg onload='alert(1)'/>", b"not an image"):
        assert client.post("/api/note-images", files={"file": ("fake.png", payload, "image/png")}).status_code == 415
    assert client.post("/api/note-images", files={"file": ("broken.png", PNG[:16])}).status_code == 422
    settings.max_upload_bytes = 20
    assert client.post("/api/note-images", files={"file": ("large.png", PNG)}).status_code == 413
    assert client.get("/api/note-images/not-an-image.png").status_code == 404
    assert client.get(f"/api/note-images/{'0' * 64}.png").status_code == 404
