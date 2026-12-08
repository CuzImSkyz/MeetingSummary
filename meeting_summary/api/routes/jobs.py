"""HTTP-Routen für Verarbeitungsaufträge."""

from pathlib import Path
from typing import Annotated
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import FileResponse

from ...application.job_service import ProcessingJobService
from ...application.processing_jobs import ProcessingJobStatus
from ...exceptions import (
    AudioUploadTooLargeError,
    EmptyAudioUploadError,
    UnsupportedAudioFormatError,
)
from ...services.audio_upload import LocalAudioUploadStore
from ..dependencies import (
    get_audio_upload_store,
    get_job_service,
    get_result_directory,
)
from ..schemas.jobs import JobResponse


router = APIRouter(tags=["jobs"])

JobServiceDependency = Annotated[
    ProcessingJobService,
    Depends(get_job_service),
]

AudioUploadStoreDependency = Annotated[
    LocalAudioUploadStore,
    Depends(get_audio_upload_store),
]

ResultDirectoryDependency = Annotated[
    Path,
    Depends(get_result_directory),
]


@router.post(
    "/jobs",
    response_model=JobResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
def create_job(
    audio: Annotated[UploadFile, File()],
    job_service: JobServiceDependency,
    audio_upload_store: AudioUploadStoreDependency,
    result_directory: ResultDirectoryDependency,
) -> JobResponse:
    job_id = uuid4()
    suffix = Path(audio.filename or "").suffix

    result_directory.mkdir(
        parents=True,
        exist_ok=True,
    )

    try:
        audio_path = audio_upload_store.save(
            audio.file,
            job_id,
            suffix,
        )
    except EmptyAudioUploadError as error:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(error),
        ) from error
    except AudioUploadTooLargeError as error:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=str(error),
        ) from error
    except UnsupportedAudioFormatError as error:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail=str(error),
        ) from error

    result_path = result_directory / f"{job_id}.pdf"

    try:
        job = job_service.submit(
            audio_path,
            result_path,
            job_id=job_id,
        )
    except Exception:
        audio_path.unlink(missing_ok=True)
        raise

    return JobResponse.from_job(job)


@router.get(
    "/jobs/{job_id}",
    response_model=JobResponse,
)
async def get_job_status(
    job_id: UUID,
    job_service: JobServiceDependency,
) -> JobResponse:
    job = job_service.get(job_id)

    if job is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Verarbeitungsauftrag wurde nicht gefunden.",
        )

    return JobResponse.from_job(job)


@router.get(
    "/jobs/{job_id}/result",
    response_class=FileResponse,
)
def download_job_result(
    job_id: UUID,
    job_service: JobServiceDependency,
    inline: bool = False,
) -> FileResponse:
    job = job_service.get(job_id)

    if job is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Verarbeitungsauftrag wurde nicht gefunden.",
        )

    if job.status is not ProcessingJobStatus.COMPLETED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Das Ergebnis ist noch nicht verfügbar.",
        )

    result_path = job.result_path

    if result_path is None or not result_path.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Die Ergebnisdatei ist nicht verfügbar.",
        )

    return FileResponse(
        path=result_path,
        media_type="application/pdf",
        filename=f"MeetMe-{job_id}.pdf",
        content_disposition_type="inline" if inline else "attachment",
    )
