interface LaunchParams {
  files?: readonly FileSystemHandle[];
}
interface LaunchQueue {
  setConsumer(consumer: (params: LaunchParams) => void): void;
}

/** File Handling API: called when the installed PWA is opened with image files. */
export function onLaunchFiles(cb: (files: File[]) => void): void {
  const queue = (window as unknown as { launchQueue?: LaunchQueue }).launchQueue;
  if (!queue) return;
  queue.setConsumer(async (params) => {
    const handles = (params.files ?? []).filter((h): h is FileSystemFileHandle => h.kind === 'file');
    if (!handles.length) return;
    const files = await Promise.all(handles.map((h) => h.getFile()));
    cb(files);
  });
}
