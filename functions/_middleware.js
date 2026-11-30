export async function onRequest(context) {
  const url = new URL(context.request.url);
  if (/^\/black-friday(?:\/|$)/i.test(url.pathname)) {
    return new Response('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Black Friday encerrada | Universal</title><body style="margin:0;background:#101010;color:white;font:18px Arial;text-align:center;padding:12vh 20px"><img src="/universal-logo.png" alt="Universal" style="width:min(260px,85%)"><h1>Black Friday encerrada</h1><p>Esta campanha terminou.</p><a style="color:#ffd27b" href="/">Voltar ao site da Universal</a></body></html>',{status:410,headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store','x-robots-tag':'noindex'}});
  }
  if (url.hostname.toLowerCase().startsWith('painel.') && url.pathname === '/') {
    url.pathname = '/painel/';
    return Response.redirect(url.toString(), 302);
  }
  return context.next();
}
