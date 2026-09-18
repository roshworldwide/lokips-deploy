export const PushNotifications = {
  get isSupported(): boolean {
    return 'Notification' in window;
  },

  get permission(): NotificationPermission {
    if (!this.isSupported) return 'denied';
    return Notification.permission;
  },

  async requestPermission(): Promise<NotificationPermission> {
    if (!this.isSupported) return 'denied';
    if (Notification.permission !== 'default') return Notification.permission;
    try {
      return await Notification.requestPermission();
    } catch {
      return 'denied';
    }
  },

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
      setTimeout(() => n.close(), 8000);
    } catch {
    }
  },
};
