/** Window event the album uploader sends whenever its "files still moving" state changes. */
export const UPLOAD_BUSY_EVENT = "sultan:album-upload-busy";
export type UploadBusyDetail = { albumId: string; busy: boolean };
