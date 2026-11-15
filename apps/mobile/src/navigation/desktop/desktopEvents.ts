const composeListeners = new Set<() => void>();

/** Actions of the desktop shell that screens can trigger from anywhere. */
export const desktopEvents = {
  /** Subscribes to "open the new-post dialog"; returns the unsubscribe function. */
  onOpenCompose(listener: () => void): () => void {
    composeListeners.add(listener);

    return () => composeListeners.delete(listener);
  },
  /** Opens the new-post dialog (side navigation "Đăng bài", the feed's composer row). */
  openCompose(): void {
    composeListeners.forEach((listener) => listener());
  },
};
