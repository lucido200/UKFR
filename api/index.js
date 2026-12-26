const { handleRequest } = require('../server');

module.exports = async function handler(request, response) {
  if (!process.env.DATABASE_URL) {
    response.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify({ error: 'DATABASE_URL ist auf dem Server nicht konfiguriert.' }));
    return;
  }

  try {
    const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
    const route = url.searchParams.get('__ukfRoute') || '';
    const routePath = route.split('/').filter(Boolean).map(encodeURIComponent).join('/');
    url.searchParams.delete('__ukfRoute');
    request.url = `/api/${routePath}${url.search}`;
    await handleRequest(request, response);
  } catch (error) {
    console.error('Vercel API request failed:', error);
    if (!response.headersSent) {
      response.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      response.end(JSON.stringify({ error: 'Die Anfrage konnte nicht verarbeitet werden.' }));
    }
  }
};
