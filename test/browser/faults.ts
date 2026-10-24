import type { IncomingMessage, ServerResponse } from 'node:http';

export type Handler = (request: IncomingMessage, response: ServerResponse) => void;

export interface DevServer {
    readonly middlewares: { use: (path: string, handler: Handler) => void };
}

export const FAULT_PATH = '/faults';

export const faults = (): { name: string; configureServer: (server: DevServer) => void } => ({
    name: 'mtg-faults',
    configureServer(server) {
        server.middlewares.use(FAULT_PATH, (request, response) => {
            response.statusCode = Number(/^\/(\d{3})\//.exec(request.url ?? '')?.[1] ?? 500);
            response.end();
        });
    },
});
