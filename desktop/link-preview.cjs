const dns = require('node:dns');
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');
const zlib = require('node:zlib');
const ipaddr = require('ipaddr.js');
const { Parser } = require('htmlparser2');

const pageLimit = 1024 * 1024;
const imageLimit = 5 * pageLimit;

function publicAddress(address) {
  const ip = ipaddr.parse(address);
  return ip.range() === 'unicast' && (ip.kind() === 'ipv4' || ip.match(ipaddr.parse('2000::'), 3));
}

// Resolve inside the socket lookup so the connection uses the address we checked.
function publicLookup(hostname, options, callback) {
  dns.lookup(hostname, { all: true, order: 'ipv4first' }, (error, addresses) => {
    if (error) return callback(error);
    const allowed = addresses.filter(({ address }) => publicAddress(address));
    if (!allowed.length) return callback(new Error('Dirección no pública'));
    if (options.all) callback(null, allowed);
    else callback(null, allowed[0].address, allowed[0].family);
  });
}

function checkURL(url) {
  const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port ||
      url.href.length > 8192 || (net.isIP(host) ? !publicAddress(host) :
        !host.includes('.') || /\.(localhost|local|internal|lan|home)$/i.test(host))) {
    throw new Error('Dirección no admitida');
  }
}

async function download(url, image, signal) {
  for (let redirects = 0; redirects <= 4; redirects++) {
    checkURL(url);
    const transport = url.protocol === 'https:' ? https : http;
    const response = await new Promise((resolve, reject) => {
      transport.get(url, {
        agent: false, lookup: publicLookup, signal,
        headers: {
          'User-Agent': 'Trama/1.7 (link preview)',
          Accept: image ? 'image/webp,image/png,image/jpeg,image/gif,image/avif' : 'text/html,application/xhtml+xml',
          'Accept-Encoding': 'identity',
        },
      }, resolve).on('error', reject);
    });
    try {
      const { statusCode, headers } = response;
      if ([301, 302, 303, 307, 308].includes(statusCode) && headers.location) {
        url = new URL(headers.location, url);
        continue;
      }
      if (statusCode !== 200) throw new Error('Página no disponible');
      const type = headers['content-type'] || '';
      const mime = type.split(';')[0].trim().toLowerCase();
      if (image ? !/^image\/(png|jpeg|webp|gif|avif)$/.test(mime) :
        !['text/html', 'application/xhtml+xml'].includes(mime)) throw new Error('Formato no admitido');
      const limit = image ? imageLimit : pageLimit;
      const chunks = [];
      let size = 0;
      const encoding = headers['content-encoding'];
      for await (const chunk of response) {
        size += chunk.length;
        if (size > limit && (image || (encoding && encoding !== 'identity'))) throw new Error('Archivo demasiado grande');
        chunks.push(chunk);
        if (!image && size >= limit) break;
      }
      let bytes = Buffer.concat(chunks);
      if (encoding === 'gzip' || encoding === 'br' || encoding === 'deflate') {
        const decode = encoding === 'br' ? zlib.brotliDecompressSync : zlib.unzipSync;
        bytes = decode(bytes, { maxOutputLength: limit });
      }
      return { bytes, type, mime, url };
    } finally {
      response.destroy();
    }
  }
  throw new Error('Demasiadas redirecciones');
}

function parseMetadata(page) {
  const charset = page.type.match(/charset\s*=\s*["']?([\w-]+)/i)?.[1] || 'utf-8';
  let html;
  try { html = new TextDecoder(charset).decode(page.bytes); }
  catch { html = page.bytes.toString('utf8'); }
  const tags = new Map();
  let base;
  const parser = new Parser({
    onopentag(name, attrs) {
      if (name === 'body') parser.pause();
      if (name === 'base' && attrs.href && !base) base = attrs.href;
      if (name !== 'meta' || !attrs.content) return;
      const key = (attrs.property || attrs.name || '').trim().toLowerCase();
      const value = attrs.content.replace(/\s+/g, ' ').trim();
      if (value && key.startsWith('og:') && !tags.has(key)) tags.set(key, value);
    },
    onclosetag(name) {
      if (name === 'head') parser.pause();
    },
  });
  parser.end(html);
  const preview = {
    title: (tags.get('og:title') || '').slice(0, 300),
    description: (tags.get('og:description') || '').slice(0, 600),
    site: (tags.get('og:site_name') || '').slice(0, 100),
  };
  const image = tags.get('og:image:secure_url') || tags.get('og:image') || tags.get('og:image:url');
  let imageURL;
  if (image) {
    try { imageURL = new URL(image, base ? new URL(base, page.url) : page.url); }
    catch { /* Invalid images do not invalidate the text. */ }
  }
  return { preview, imageURL };
}

async function linkPreview(value) {
  if (typeof value !== 'string' || value.length > 3000) return null;
  try {
    const page = await download(new URL(value), false, AbortSignal.timeout(8000));
    const { preview, imageURL } = parseMetadata(page);
    if (imageURL) {
      try {
        const { bytes, mime } = await download(imageURL, true, AbortSignal.timeout(6000));
        preview.image = { bytes, mime };
      } catch { /* A blocked or missing image still allows a text preview. */ }
    }
    return Object.values(preview).some(Boolean) ? preview : null;
  } catch {
    return null;
  }
}

module.exports = { linkPreview };
