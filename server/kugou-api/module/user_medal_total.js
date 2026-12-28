/**
 * 我的勋章统计
 * @route /user/medal/total
 */
module.exports = (params, useAxios) => {
  const cookie = params?.cookie || {};
  return useAxios({
    url: '/medal/v2/medal/user_total',
    method: 'GET',
    params: {
      userid: params?.userid || cookie.userid || 0,
    },
    encryptType: 'android',
    cookie,
  });
};
