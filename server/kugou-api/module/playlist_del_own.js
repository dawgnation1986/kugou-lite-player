// 删除自建歌单（type=0）/ 取消收藏歌单（type=1）
// 与 playlist_del.js 的 /v2/delete_list 协议一致，但允许指定 type。
const { playlistAesEncrypt, playlistAesDecrypt, rsaEncrypt2, signParamsKey, clientver, appid } = require('../util');

module.exports = (params, useAxios) => {
  const answer = { status: 500, body: {}, cookie: [] };
  return new Promise(async (resolve) => {
    try {
      const userid = params?.userid || params?.cookie?.userid || 0;
      const token = params?.token || params?.cookie?.token || '';
      const clienttime = Math.floor(Date.now() / 1000);
      const type = Number(params?.type ?? 0) === 1 ? 1 : 0;

      const dataMap = {
        listid: Number(params.listid),
        total_ver: Number(params?.total_ver || 0),
        type,
      };

      const aesEncrypt = playlistAesEncrypt(dataMap);
      const p = rsaEncrypt2({ aes: aesEncrypt.key, uid: userid, token }).toUpperCase();

      const paramsMap = {
        clienttime,
        key: signParamsKey(clienttime.toString()),
        last_area: 'gztx',
        clientver,
        appid,
        last_time: clienttime,
        p,
      };

      const respone = await useAxios({
        url: '/v2/delete_list',
        params: paramsMap,
        data: aesEncrypt.str,
        method: 'post',
        encryptType: 'android',
        headers: { 'x-router': 'cloudlist.service.kugou.com' },
        responseType: 'arraybuffer',
        cookie: params?.cookie || {},
      });

      respone.body = playlistAesDecrypt({ str: respone.body.toString('base64'), key: aesEncrypt.key });
      resolve(respone);
    } catch (error) {
      console.log(error);
      answer.body = error;
      resolve(answer);
    }
  });
};