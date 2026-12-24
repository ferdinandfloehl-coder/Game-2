import { useEffect, useState } from 'react';
import { pairRequest, readMessage } from './pairing';

const waiting = { status: 'waiting', phase: 'lobby', level: 0 };
const lost = { status: 'reconnecting', phase: 'paused', level: 0 };

export function useCompanion(pairing, active) {
  const [signal, setSignal] = useState(waiting);
  useEffect(() => {
    if (!pairing || !active) {
      setSignal(waiting);
      return;
    }
    let disposed = false;
    let terminal = false;
    let socket;
    let retry;
    let deadline;
    let heartbeat;
    let lastReceived = 0;
    let opened = false;

    function clearTimers() {
      clearTimeout(retry);
      clearTimeout(deadline);
      clearInterval(heartbeat);
    }

    function connect() {
      if (disposed || terminal) return;
      opened = false;
      const link = new WebSocket(pairing.endpoint);
      socket = link;
      function fail(text) {
        terminal = true;
        clearTimers();
        setSignal({ ...waiting, status: 'error', text });
        link.close();
      }
      deadline = setTimeout(() => link.close(), 6500);
      link.onopen = () => {
        if (!disposed) link.send(pairRequest(pairing));
      };
      link.onmessage = event => {
        if (disposed || link !== socket || terminal) return;
        const message = readMessage(event.data);
        if (!message) return;
        if (message.type === 'error') {
          fail(typeof message.text === 'string' ? message.text : 'Prüfe die Kopplung auf dem iPad.');
        } else if (message.type === 'haptic-replaced') {
          fail('Diese Spielerfarbe ist auf einem anderen iPhone verbunden.');
        } else if (message.type === 'haptic-joined') {
          if (message.code !== pairing.code || message.player !== pairing.player) return;
          opened = true;
          lastReceived = Date.now();
          clearTimeout(deadline);
          heartbeat = setInterval(() => {
            if (Date.now() - lastReceived > 4000) link.close();
          }, 1000);
          setSignal({ ...waiting, status: 'connected' });
        } else if (opened) {
          lastReceived = Date.now();
          const level = message.phase === 'playing' ? message.level : 0;
          setSignal(previous => previous.status === 'connected' && previous.phase === message.phase &&
            previous.level === level ? previous : { status: 'connected', phase: message.phase, level });
        }
      };
      link.onclose = event => {
        if (disposed || link !== socket || terminal) return;
        clearTimers();
        if (event.code === 4001 || event.code === 4004) {
          setSignal({ ...waiting, status: 'error',
            text: event.code === 4001 ? 'Diese Spielerfarbe ist auf einem anderen iPhone verbunden.' : 'Der Spielraum ist abgelaufen.' });
          return;
        }
        setSignal(lost);
        retry = setTimeout(connect, 1200);
      };
      link.onerror = () => link.close();
    }

    setSignal({ ...waiting, status: 'connecting' });
    connect();
    return () => {
      disposed = true;
      clearTimers();
      socket?.close();
    };
  }, [pairing, active]);
  return signal;
}
