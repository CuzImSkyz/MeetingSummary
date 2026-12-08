"""Tests für die Jobstatus-API."""

import pytest

from pathlib import Path
from unittest.mock import Mock
from uuid import UUID, uuid4

from fastapi import FastAPI
from fastapi.testclient import TestClient

from meeting_summary.api.app import create_app
from meeting_summary.api.runtime import ApiRuntime
from meeting_summary.application.job_service import ProcessingJobService
from meeting_summary.application.processing_jobs import (
    ProcessingJob,
    ProcessingJobStatus,
)
from meeting_summary.services.audio_upload import LocalAudioUploadStore
from meeting_summary.pipeline import ProcessingStage


def create_test_app(
    job_service: ProcessingJobService,
    *,
    audio_upload_store: LocalAudioUploadStore | None = None,
    result_directory: Path = Path("results"),
) -> FastAPI:
    runtime = Mock(spec=ApiRuntime)
    runtime.job_service = job_service
    runtime.audio_upload_store = (
        audio_upload_store
        if audio_upload_store is not None
        else Mock(spec=LocalAudioUploadStore)
    )
    runtime.result_directory = result_directory

    return create_app(
        runtime_factory=Mock(return_value=runtime),
    )


def test_create_job_stores_audio_and_queues_processing(
    tmp_path: Path,
) -> None:
    upload_directory = tmp_path / "uploads"
    result_directory = tmp_path / "results"
    audio_upload_store = LocalAudioUploadStore(
        upload_directory,
        max_bytes=1024,
        chunk_size=2,
    )
    job_service = Mock(spec=ProcessingJobService)

    def submit(
        audio_path: Path,
        result_path: Path,
        *,
        job_id: UUID,
    ) -> ProcessingJob:
        assert audio_path == (
            upload_directory / f"{job_id}.webm"
        )
        assert audio_path.read_bytes() == b"audio"
        assert result_path == (
            result_directory / f"{job_id}.pdf"
        )
        return ProcessingJob(
            job_id=job_id,
            status=ProcessingJobStatus.QUEUED,
        )

    job_service.submit.side_effect = submit

    app = create_test_app(
        job_service,
        audio_upload_store=audio_upload_store,
        result_directory=result_directory,
    )

    with TestClient(app) as client:
        response = client.post(
            "/api/jobs",
            files={
                "audio": (
                    "meeting.webm",
                    b"audio",
                    "audio/webm",
                )
            },
        )

    payload = response.json()
    response_job_id = UUID(payload["job_id"])

    assert response.status_code == 202
    assert payload == {
        "job_id": str(response_job_id),
        "status": "queued",
        "stage": None,
        "error_message": None,
        "result_available": False,
    }
    assert result_directory.is_dir()
    assert (
        upload_directory / f"{response_job_id}.webm"
    ).read_bytes() == b"audio"
    job_service.submit.assert_called_once()


def test_get_job_returns_public_status() -> None:
    job_id = uuid4()
    job = ProcessingJob(
        job_id=job_id,
        status=ProcessingJobStatus.QUEUED,
    )
    job_service = Mock(spec=ProcessingJobService)
    job_service.get.return_value = job

    with TestClient(create_test_app(job_service)) as client:
        response = client.get(f"/api/jobs/{job_id}")

        assert response.status_code == 200
        assert response.json() == {
            "job_id": str(job_id),
            "status": "queued",
            "stage": None,
            "error_message": None,
            "result_available": False,
        }
    job_service.get.assert_called_once_with(job_id)


def test_get_unknown_job_returns_not_found() -> None:
    job_id = uuid4()
    job_service = Mock(spec=ProcessingJobService)
    job_service.get.return_value = None

    with TestClient(create_test_app(job_service)) as client:
        response = client.get(f"/api/jobs/{job_id}")

        assert response.status_code == 404
        assert response.json() == {
            "detail": "Verarbeitungsauftrag wurde nicht gefunden."
        }

    job_service.get.assert_called_once_with(job_id)


def test_get_job_rejects_invalid_uuid() -> None:
    job_service = Mock(spec=ProcessingJobService)

    with TestClient(create_test_app(job_service)) as client:
        response = client.get("/api/jobs/not-a-uuid")

    assert response.status_code == 422
    job_service.get.assert_not_called()


@pytest.mark.parametrize(
(
        "filename",
        "content",
        "max_bytes",
        "expected_status",
        "expected_detail",
    ),
    [
        (
            "empty.webm",
            b"",
            10,
            400,
            "Die hochgeladene Audiodatei ist leer.",
        ),
        (
            "large.webm",
            b"12345",
            4,
            413,
            "Die hochgeladene Audiodatei überschreitet "
            "das Größenlimit.",
        ),
        (
            "meeting.exe",
            b"content",
            10,
            415,
            "Nicht unterstütztes Audioformat: .exe",
        ),
    ],
)
def test_create_job_rejects_invalid_upload(
    tmp_path: Path,
    filename: str,
    content: bytes,
    max_bytes: int,
    expected_status: int,
    expected_detail: str,
) -> None:
    upload_directory = tmp_path / "uploads"
    upload_store = LocalAudioUploadStore(
        upload_directory,
        max_bytes=max_bytes,
        chunk_size=2,
    )
    job_service = Mock(spec=ProcessingJobService)
    app = create_test_app(
        job_service,
        audio_upload_store=upload_store,
        result_directory=tmp_path / "results",
    )

    with TestClient(app) as client:
        response = client.post(
            "/api/jobs",
            files={
                "audio": (
                    filename,
                    content,
                    "application/octet-stream",
                )
            },
        )

    assert response.status_code == expected_status
    assert response.json() == {
        "detail": expected_detail,
    }
    job_service.submit.assert_not_called()
    assert (
        not upload_directory.exists()
        or not any(upload_directory.iterdir())
    )


def test_create_job_removes_upload_when_submission_fails(
    tmp_path: Path,
) -> None:
    upload_directory = tmp_path / "uploads"
    upload_store = LocalAudioUploadStore(
        upload_directory,
        max_bytes=1024,
    )
    job_service = Mock(spec=ProcessingJobService)
    job_service.submit.side_effect = RuntimeError(
        "Task-Runner ist nicht verfügbar."
    )
    app = create_test_app(
        job_service,
        audio_upload_store=upload_store,
        result_directory= tmp_path / "results",
    )

    with TestClient(
        app,
        raise_server_exceptions=False,
    ) as client:
        response = client.post(
            "api/jobs",
            files={
                "audio": (
                    "meeting.webm",
                    b"audio",
                    "audio/webm",
                )
            },
        )

    assert response.status_code == 500
    assert not any(upload_directory.iterdir())
    job_service.submit.assert_called_once()


@pytest.mark.parametrize(
    ("query", "expected_disposition"),
    [
        ("", "attachment"),
        ("?inline=true", "inline"),
    ],
    ids=["download", "preview"],
)
def test_result_returns_completed_pdf(
    tmp_path: Path,
    query: str,
    expected_disposition: str,
) -> None:
    job_id = uuid4()
    result_path = tmp_path / "meeting.pdf"
    pdf_content = b"%PDF-1.4\nTest content"
    result_path.write_bytes(pdf_content)

    job_service = Mock(spec=ProcessingJobService)
    job_service.get.return_value = ProcessingJob(
        job_id=job_id,
        status=ProcessingJobStatus.COMPLETED,
        stage=ProcessingStage.COMPLETED,
        result_path=result_path,
    )

    with TestClient(create_test_app(job_service)) as client:
        response = client.get(f"/api/jobs/{job_id}/result{query}")

    assert response.status_code == 200
    assert response.content == pdf_content
    assert response.headers["content-type"] == "application/pdf"
    assert response.headers["content-disposition"] == (
        f'{expected_disposition}; filename="MeetMe-{job_id}.pdf"'
    )
    assert result_path.read_bytes() == pdf_content
    job_service.get.assert_called_once_with(job_id)


def test_download_rejects_running_job() -> None:
    job_id = uuid4()

    job_service = Mock(spec=ProcessingJobService)
    job_service.get.return_value = ProcessingJob(
        job_id=job_id,
        status=ProcessingJobStatus.RUNNING,
        stage=ProcessingStage.EXPORTING,
    )

    with TestClient(create_test_app(job_service)) as client:
        response = client.get(f"/api/jobs/{job_id}/result")

    assert response.status_code == 409
    assert response.json() == {
        "detail": "Das Ergebnis ist noch nicht verfügbar."
    }


def test_download_unknown_job_returns_not_found() -> None:
    job_id = uuid4()
    job_service = Mock(spec=ProcessingJobService)
    job_service.get.return_value = None

    with TestClient(create_test_app(job_service)) as client:
        response = client.get(f"/api/jobs/{job_id}/result")

    assert response.status_code == 404
    assert response.json() == {
        "detail": "Verarbeitungsauftrag wurde nicht gefunden."
    }
    job_service.get.assert_called_once_with(job_id)


def test_download_missing_result_returns_not_found(
    tmp_path: Path,
) -> None:
    job_id = uuid4()
    result_path = tmp_path / "missing.pdf"
    job_service = Mock(spec=ProcessingJobService)
    job_service.get.return_value = ProcessingJob(
        job_id=job_id,
        status=ProcessingJobStatus.COMPLETED,
        stage=ProcessingStage.COMPLETED,
        result_path=result_path,
    )

    with TestClient(create_test_app(job_service)) as client:
        response = client.get(f"/api/jobs/{job_id}/result")

    assert response.status_code == 404
    assert response.json() == {
        "detail": "Die Ergebnisdatei ist nicht verfügbar."
    }
    job_service.get.assert_called_once_with(job_id)
