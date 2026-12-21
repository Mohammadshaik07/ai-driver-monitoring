import { getStoredToken } from "./api";

function resolveWsBase() {
  if (import.meta.env.VITE_WS_URL) {
    return import.meta.env.VITE_WS_URL;
  }
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}`;
}

export class MonitorSocketClient {
  constructor(sessionId, handlers = {}) {
    this.sessionId = sessionId;
    this.handlers = handlers;
    this.ws = null;
    this.closedManually = false;
  }

  connect() {
    const token = encodeURIComponent(getStoredToken());
    const url = `${resolveWsBase()}/ws/monitor/${this.sessionId}?token=${token}`;
    this.ws = new WebSocket(url);

    this.ws.onopen = () => {
      this.handlers.onOpen?.();
    };

    this.ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        this.handlers.onMessage?.(data);
      } catch (err) {
        this.handlers.onError?.(err);
      }
    };

    this.ws.onerror = (event) => {
      this.handlers.onError?.(event);
    };

    this.ws.onclose = (event) => {
      this.handlers.onClose?.(event);
    };
  }

  sendFrame(imageBase64, timestampSec) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    this.ws.send(
      JSON.stringify({
        type: "frame",
        image_base64: imageBase64,
        timestamp: timestampSec
      })
    );
    return true;
  }

  close() {
    this.closedManually = true;
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}
