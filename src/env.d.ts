// File System Access API (Chrome, Edge). Not in TypeScript's DOM types yet.
interface FileSystemHandlePermissionDescriptor { mode?: 'read' | 'readwrite' }
interface FileSystemFileHandle {
  queryPermission?(d?: FileSystemHandlePermissionDescriptor): Promise<PermissionState>;
  requestPermission?(d?: FileSystemHandlePermissionDescriptor): Promise<PermissionState>;
}
interface Window {
  showOpenFilePicker(o?: { multiple?: boolean }): Promise<FileSystemFileHandle[]>;
  showSaveFilePicker(o?: { suggestedName?: string }): Promise<FileSystemFileHandle>;
}
