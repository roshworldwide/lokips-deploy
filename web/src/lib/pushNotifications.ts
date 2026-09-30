/**
 * PushNotifications — Browser Push Notification helper
 * - requestPermission(): ask the user to allow notifications
 * - send(): dispatch a browser notification (only when tab is not focused)
 * - isSupported: whether the browser supports the Notifications API
 */

export const PushNotifications = {
  get isSupported(): boolean {
    return 'Notification' in window;
  },

  get permission(): NotificationPermission {
    if (!this.isSupported) return 'denied';
    return Notification.permission;
  },

  /** Request browser notification permission */
  async requestPermission(): Promise<NotificationPermission> {
    if (!this.isSupported) return 'denied';
    if (Notification.permission !== 'default') return Notification.permission;
    try {
      return await Notification.requestPermission();
    } catch {
      return 'denied';
    }
  },

  /**
   * Send a browser push notification.
   * Only fires when the tab is in the background (document.hidden).
   * Falls back silently if permission is not granted.
   */
  send(
    title: string,
    body: string,
    icon: string | null = null,
    badge: string | null = null,
    tag?: string,
    onClick?: () => void
  ): void {
    if (!this.isSupported) return;
    if (Notification.permission !== 'granted') return;
    // Only fire when tab is not visible (background)
    if (!document.hidden) return;

    try {
      const options: NotificationOptions = {
        body,
        icon: icon || '/favicon.ico',
        badge: badge || '/favicon.ico',
        tag: tag || `lokips-${Date.now()}`,
      };
      const n = new Notification(title, options);
      if (onClick) {
        n.onclick = () => {
          window.focus();
          onClick();
          n.close();
        };
      } else {
        n.onclick = () => {
          window.focus();
          n.close();
        };
      }
      // Auto-close after 8 seconds
      setTimeout(() => n.close(), 8000);
    } catch {
      // Silently fail
    }
  },
};
