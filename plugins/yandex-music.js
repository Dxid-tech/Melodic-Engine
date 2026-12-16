module.exports = {
  id: 'yandex',
  name: 'Yandex Music',
  version: '1.0',
  loginUrl: 'https://oauth.yandex.ru/authorize?response_type=token&client_id=23cabbbdc6cd418abb4b39c32c41195d',
  loginHint:
    'Inicia sesión en la página, copia el valor access_token de la URL final (empieza por y0_ o AQAA) y pégalo aquí. También sirve una cookie con Session_id.',
  async search(query, ctx) {
    const r = await ctx.fetch(
      'https://api.music.yandex.net/search?type=track&page=0&nocorrect=false&text=' + encodeURIComponent(query),
      { headers: headers(ctx) }
    );
    const data = await r.json();
    const list = (data.result && data.result.tracks && data.result.tracks.results) || [];
    return list.map(toItem);
  },
  async library(ctx) {
    const h = headers(ctx);
    const about = await (await ctx.fetch('https://api.music.yandex.net/account/about', { headers: h })).json();
    const uid = about.result && about.result.uid;
    if (!uid) throw new Error('Sesión no válida: ' + JSON.stringify(about.error || about).slice(0, 80));
    const likes = await (await ctx.fetch('https://api.music.yandex.net/users/' + uid + '/likes/tracks', { headers: h })).json();
    const ids = ((likes.result && likes.result.library && likes.result.library.tracks) || []).map(function (t) { return t.id; });
    const out = [];
    for (let i = 0; i < ids.length; i += 100) {
      const res = await ctx.fetch('https://api.music.yandex.net/tracks', {
        method: 'POST',
        headers: Object.assign({ 'Content-Type': 'application/x-www-form-urlencoded' }, h),
        body: 'with-positions=False&track-ids=' + ids.slice(i, i + 100).join(','),
      });
      ((await res.json()).result || []).forEach(function (t) { out.push(toItem(t)); });
    }
    return out;
  },
  async resolve(track, ctx) {
    const h = headers(ctx);
    const infoRes = await ctx.fetch('https://api.music.yandex.net/tracks/' + track.id + '/download-info', { headers: h });
    const infos = ((await infoRes.json()).result || []).filter(function (i) { return i.codec === 'mp3'; });
    infos.sort(function (a, b) { return b.bitrateInKbps - a.bitrateInKbps; });
    if (!infos.length) return null;
    const xmlRes = await ctx.fetch(infos[0].downloadInfoUrl + '&format=json', { headers: h });
    const d = await xmlRes.json();
    const sign = md5('XGRlBW9FXlekgbPrRHuSiA' + d.path.slice(1) + d.s);
    return { url: 'https://' + d.host + '/get-mp3/' + sign + '/' + d.ts + d.path };
  },
};

function toItem(t) {
  return {
    id: t.id,
    title: t.title + (t.version ? ' (' + t.version + ')' : ''),
    artist: (t.artists || []).map(function (a) { return a.name; }).join(', '),
    album: t.albums && t.albums[0] ? t.albums[0].title : '',
    cover: t.coverUri ? 'https://' + t.coverUri.replace('%%', '400x400') : undefined,
    duration: Math.round((t.durationMs || 0) / 1000),
  };
}

// OAuth tokens go in Authorization; anything containing "=" is treated as a cookie string
function headers(ctx) {
  const h = { 'X-Yandex-Music-Client': 'YandexMusicAndroid/24023231' };
  const c = ctx.cookie || '';
  if (c && c.indexOf('=') === -1) {
    h.Authorization = 'OAuth ' + c;
    h.Cookie = '';
  }
  return h;
}

function md5(str) {
  var bytes = unescape(encodeURIComponent(str)).split('').map(function (c) { return c.charCodeAt(0); });
  var K = [], S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21], i;
  for (i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0;
  var len = bytes.length, bitLen = len * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (i = 0; i < 8; i++) bytes.push(i < 4 ? (bitLen >>> (8 * i)) & 255 : 0);
  var a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  for (var o = 0; o < bytes.length; o += 64) {
    var M = [];
    for (i = 0; i < 16; i++) M[i] = bytes[o + i * 4] | (bytes[o + i * 4 + 1] << 8) | (bytes[o + i * 4 + 2] << 16) | (bytes[o + i * 4 + 3] << 24);
    var A = a0, B = b0, C = c0, D = d0;
    for (i = 0; i < 64; i++) {
      var F, g;
      if (i < 16) { F = (B & C) | (~B & D); g = i; }
      else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
      else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
      else { F = C ^ (B | ~D); g = (7 * i) % 16; }
      F = (F + A + K[i] + M[g]) | 0;
      A = D; D = C; C = B;
      var s = S[(i >> 4) * 4 + (i % 4)];
      B = (B + ((F << s) | (F >>> (32 - s)))) | 0;
    }
    a0 = (a0 + A) | 0; b0 = (b0 + B) | 0; c0 = (c0 + C) | 0; d0 = (d0 + D) | 0;
  }
  return [a0, b0, c0, d0].map(function (n) {
    var h = '';
    for (var j = 0; j < 4; j++) h += ('0' + ((n >>> (8 * j)) & 255).toString(16)).slice(-2);
    return h;
  }).join('');
}
