import {setTimeout as delay} from 'node:timers/promises';

// Workspace mode has no TCP endpoint. These two inherited streams
// belong only to the signed child started by this package. Never discover or
// attach to an already running application.
const idOk = value => typeof value === 'string' && /^[\w.-]{1,200}$/.test(value);
const privatePage = info => {
  if (info?.type !== 'page' || !idOk(info.targetId) || typeof info.url !== 'string' ||
      !/^app:\/\/-\/index\.html(?:[?#]|$)/.test(info.url)) return false;
  const route = new URL(info.url).searchParams.get('initialRoute') || '';
  return !/^\/avatar-overlay(?:\/|$)/.test(route);
};

export class WorkspacePipe {
  #abort = new AbortController();
  #pending = new Map();
  #sessions = new Map();
  #last = 0;
  #buffer = '';
  #input;
  #output;
  constructor(child) {
    this.#input = child.stdio[3];
    this.#output = child.stdio[4];
    const end = () => this.close();
    child.once('exit', end);
    child.once('error', end);
    for (const stream of [this.#input, this.#output]) {
      stream.on('error', end);
      stream.once('close', end);
    }
    this.#output.setEncoding('utf8');
    this.#output.on('end', end);
    this.#output.on('data', part => {
      this.#buffer += part;
      for (;;) {
        const end = this.#buffer.indexOf('\0');
        if (end < 0) break;
        const raw = this.#buffer.slice(0, end);
        this.#buffer = this.#buffer.slice(end + 1);
        if (raw.length > 16 * 1024 * 1024) { this.close(); return; }
        if (raw) {
          try { this.#receive(JSON.parse(raw)); }
          catch { this.close(); return; }
        }
      }
      if (this.#buffer.length > 16 * 1024 * 1024) this.close();
    });
  }
  get signal() { return this.#abort.signal; }
  get closed() { return this.signal.aborted; }

  #receive(message) {
    if (message.id != null) {
      const call = this.#pending.get(message.id);
      if (!call || call.sessionId !== message.sessionId) return;
      if (message.error) {
        // Never include renderer text, URLs or notification payloads in errors.
        const error = new Error(call.method + ' failed');
        error.cdpCode = message.error.code;
        call.finish(error);
      } else call.finish(null, message.result);
    } else if (message.method === 'Target.detachedFromTarget') {
      this.#detach(message.params?.sessionId);
    } else if (message.sessionId) {
      this.#sessions.get(message.sessionId)?.dispatch(message.method, message.params);
    }
  }

  #send(method, params = {}, sessionId, duration = 10000) {
    if (this.closed || (sessionId && !this.#sessions.has(sessionId))) {
      return Promise.reject(new Error('Native session ended'));
    }
    return new Promise((resolve, reject) => {
      const id = ++this.#last;
      const finish = (error, value) => {
        if (!this.#pending.delete(id)) return;
        clearTimeout(timer);
        if (error) reject(error); else resolve(value);
      };
      const timer = setTimeout(() => {
        finish(Object.assign(new Error(method + ' timed out'), {code:'ETIMEDOUT'}));
      }, duration);
      this.#pending.set(id, {method, finish, sessionId});
      try {
        this.#input.write(JSON.stringify({id, method, params, sessionId}) + '\0',
          error => { if (error) finish(error); });
      } catch (error) { finish(error); }
    });
  }

  async ready() {
    const version = await this.#send('Browser.getVersion', {}, undefined, 25000);
    if (!version?.protocolVersion) throw new Error('Native pipe not available');
  }

  async listAppTargets() {
    const {targetInfos} = await this.#send('Target.getTargets');
    return targetInfos.filter(privatePage).map(info => ({id:info.targetId, url:info.url, type:info.type}));
  }

  async connectTarget(target) {
    if (!privatePage({...target, targetId:target.id})) throw new Error('Unrecognized workspace');
    const {sessionId} = await this.#send('Target.attachToTarget', {targetId:target.id, flatten:true});
    if (this.closed || !idOk(sessionId) || this.#sessions.has(sessionId)) throw new Error('Invalid session');
    const events = new Map();
    const send = (method, params) => this.#send(method, params, sessionId);
    const session = {
      target, closed:false, send,
      on(method, fn) {
        if (!events.has(method)) events.set(method, []);
        events.get(method).push(fn);
      },
      dispatch(method, params) { for (const fn of events.get(method) || []) fn(params || {}); },
      async evaluate(expression) {
        const response = await send('Runtime.evaluate', {expression, awaitPromise:true, returnByValue:true, userGesture:false});
        if (response.exceptionDetails) throw new Error('Workspace evaluation failed');
        return response.result?.value;
      },
      close: () => {
        if (!this.#sessions.has(sessionId)) return;
        this.#detach(sessionId);
        void this.#send('Target.detachFromTarget', {sessionId}).catch(() => {});
      }
    };
    this.#sessions.set(sessionId, session);
    try {
      const {targetInfo} = await this.#send('Target.getTargetInfo', {targetId:target.id});
      if (targetInfo?.targetId !== target.id || !privatePage(targetInfo)) throw new Error('Workspace changed');
      await send('Page.enable');
      // Runtime.addBinding works without enabling console history. Never
      // subscribe to network, storage, notifications or other page events.
      // Chromium may advertise the destination while the document is
      // still about:blank. Wait only for this bounded, initial transition.
      const check = "location.href==='about:blank' ? 'pending' : (" +
        "window === top && location.protocol==='app:' && location.host==='-' && location.pathname==='/index.html' && " +
        "!/^\\/avatar-overlay(?:\\/|$)/.test(new URLSearchParams(location.search).get('initialRoute')||'') && " +
        "(document.documentElement ? true : 'pending'))";
      for (let attempt=0; ; attempt++) {
        const status = await session.evaluate(check).catch(error => {
          if (error.cdpCode === -32000 && !session.closed) return 'pending';
          throw error;
        });
        if (status === true) break;
        if (status !== 'pending' || attempt >= 12) throw new Error('Not a workspace');
        await delay(50, undefined, {signal:this.signal});
      }
      return session;
    } catch (error) {
      session.close();
      throw error;
    }
  }

  #detach(sessionId) {
    const session = this.#sessions.get(sessionId);
    if (!session) return;
    session.closed = true;
    this.#sessions.delete(sessionId);
    for (const call of this.#pending.values()) {
      if (call.sessionId === sessionId) call.finish(new Error('Workspace closed'));
    }
  }
  close() {
    if (this.closed) return;
    this.#abort.abort();
    for (const id of this.#sessions.keys()) this.#detach(id);
    for (const call of this.#pending.values()) call.finish(new Error('Native pipe closed'));
    this.#buffer = '';
    this.#input.destroy();
    this.#output.destroy();
  }
}
