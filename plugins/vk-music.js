module.exports = {
  id: 'vk',
  name: 'VK Música',
  version: '1.0',
  loginUrl:
    'https://oauth.vk.com/authorize?client_id=2685278&scope=audio,offline&redirect_uri=https://oauth.vk.com/blank.html&response_type=token&v=5.131',
  loginHint:
    'Inicia sesión y acepta. Copia la URL final (blank.html#access_token=...) o solo el access_token y pégalo aquí.',
  async search(query, ctx) {
    const data = await call(ctx, 'audio.search', { q: query, count: '30', auto_complete: '1' });
    return ((data.response && data.response.items) || []).map(function (t) {
      return {
        id: t.owner_id + '_' + t.id,
        title: t.title,
        artist: t.artist,
        album: t.album ? t.album.title : '',
        cover: t.album && t.album.thumb ? t.album.thumb.photo_300 : undefined,
        duration: t.duration,
      };
    });
  },
  async library(ctx) {
    const data = await call(ctx, 'audio.get', { count: '6000' });
    return ((data.response && data.response.items) || []).map(function (t) {
      return {
        id: t.owner_id + '_' + t.id,
        title: t.title,
        artist: t.artist,
        album: t.album ? t.album.title : '',
        cover: t.album && t.album.thumb ? t.album.thumb.photo_300 : undefined,
        duration: t.duration,
      };
    });
  },
  async resolve(track, ctx) {
    const data = await call(ctx, 'audio.getById', { audios: track.id });
    const item = data.response && data.response[0];
    return item && item.url ? { url: item.url } : null;
  },
};

function token(ctx) {
  const m = /access_token=([^&\s]+)/.exec(ctx.cookie || '');
  return m ? m[1] : (ctx.cookie || '').trim();
}

async function call(ctx, method, params) {
  const qs = Object.keys(params)
    .map(function (k) { return k + '=' + encodeURIComponent(params[k]); })
    .join('&');
  const r = await ctx.fetch(
    'https://api.vk.com/method/' + method + '?v=5.131&access_token=' + encodeURIComponent(token(ctx)) + '&' + qs,
    {
      headers: {
        Cookie: '',
        'User-Agent': 'KateMobileAndroid/56 lite-460 (Android 4.4.2; SDK 19; x86; unknown Android SDK built for x86; en)',
      },
    }
  );
  const data = await r.json();
  if (data.error) throw new Error(data.error.error_msg);
  return data;
}
