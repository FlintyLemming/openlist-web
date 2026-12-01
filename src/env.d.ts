declare const __APP_VERSION__: string

interface Window {
  OPENLIST_CONFIG?: { cdn?: string; base_path?: string; api?: string; main_color?: string }
  showSaveFilePicker?(o?: { suggestedName?: string; types?: { description?: string; accept: Record<string, string[]> }[] }): Promise<FileSystemFileHandle>
}
