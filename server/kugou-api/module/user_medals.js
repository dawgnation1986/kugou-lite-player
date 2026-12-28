/**
 * 我的勋章（酷狗概念版 / 用户中心）
 * @route /user/medals
 */
module.exports = (params, useAxios) => {
  const cookie = params?.cookie || {};
  return useAxios({
    url: '/medal/v2/user_center/my_medals',
    method: 'POST',
    params: {
      userid: params?.userid || cookie.userid || 0,
    },
    encryptType: 'android',
    cookie,
  });
};
