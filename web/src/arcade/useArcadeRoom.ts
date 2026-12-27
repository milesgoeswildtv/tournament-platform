import { useCallback, useEffect, useRef, useState } from 'react';
import type { LobbyCommand, LobbyView } from '@shared/arcade/protocol';
import { get, post, useSession, wsUrl } from '../lib/api';

type LinkState = 'connecting' | 'connected' | 'reconnecting' | 'unavailable';

export function useArcadeRoom(id: string) {
  const token = useSession()?.token;
  const path = '/api/play/lobbies/' + id;
  const [view, setView] = useState<LobbyView>();
  const [connection, setConnection] = useState<LinkState>('connecting');
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const terminal = useRef(false);

  useEffect(() => {
    if (!token) return;
    const credentials = token;
    let active = true;
    let timer: number | undefined;
    let heartbeat: number | undefined;
    let socket: WebSocket | undefined;
    let attempts = 0;

    async function connect() {
      setConnection(attempts > 0 ? 'reconnecting' : 'connecting');
      try {
        const snapshot = await get<{ view: LobbyView }>(path);
        if (!active) return;
        setView(snapshot.view);
        setError('');
      } catch (cause) {
        if (!active) return;
        const error = cause as { status?: number; message: string };
        if (error.status === 403 || error.status === 404 || error.status === 401) {
          setConnection('unavailable');
          setError(error.message);
          return;
        }
        reschedule();
        return;
      }
      const ws = new WebSocket(wsUrl(path + '/ws'), ['bearer', credentials]);
      socket = ws;
      let activity = Date.now();
      ws.onopen = () => {
        if (!active) return;
        attempts = 0;
        activity = Date.now();
        setConnection('connected');
        heartbeat = window.setInterval(() => {
          if (Date.now() - activity > 30_000) ws.close();
          else if (ws.readyState === WebSocket.OPEN) ws.send('ping');
        }, 10_000);
      };
      ws.onmessage = (event) => {
        if (!active) return;
        activity = Date.now();
        if (event.data === 'pong') return;
        const message = JSON.parse(event.data) as { t: 'state'; view: LobbyView };
        if (message.t !== 'state') return;
        terminal.current = message.view.phase === 'closed';
        setView(message.view);
      };
      ws.onclose = () => {
        window.clearInterval(heartbeat);
        if (active && !terminal.current) reschedule();
      };
    }

    function reschedule() {
      setConnection('reconnecting');
      timer = window.setTimeout(() => void connect(), Math.min(8000, 400 * 2 ** attempts++));
    }

    terminal.current = false;
    void connect();
    return () => {
      active = false;
      window.clearTimeout(timer);
      window.clearInterval(heartbeat);
      socket?.close();
    };
  }, [path, token, retry]);

  const send = useCallback(async (command: LobbyCommand) => {
    const result = await post<{ view: LobbyView | null }>(path, command);
    if (result.view?.phase === 'closed') {
      terminal.current = true;
      setView(result.view);
    }
  }, [path]);

  return { view, connection, error, send, reconnect: () => setRetry(value => value + 1) };
}
