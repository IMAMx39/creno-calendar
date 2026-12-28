import { createServer } from 'node:http';

// Stands in for a Mercure hub: GET listens, POST sends a signal to everyone, DELETE cuts the connections.
/** @type {Set<import('node:http').ServerResponse>} */
const clients = new Set();

createServer((request, response) => {
    if (request.url === '/health') {
        response.end(String(clients.size));
        return;
    }
    if (request.method === 'GET') {
        response.writeHead(200, {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
            // As cors_origins in Mercure: "*" is refused by the browser, because of the cookies
            'Access-Control-Allow-Origin': request.headers.origin ?? '',
            'Access-Control-Allow-Credentials': 'true',
        });
        response.write('retry: 100\n\n');
        clients.add(response);
        request.on('close', () => clients.delete(response));
        return;
    }
    for (const client of clients) {
        if (request.method === 'POST') {
            client.write('data: refresh\n\n');
        } else {
            client.end();
        }
    }
    response.end();
}).listen(Number(process.argv[2]), '127.0.0.1');
