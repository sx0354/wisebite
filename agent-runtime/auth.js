// JWT 验签中间件：JWT 只含 openid；family_id 由服务端按 openid 查 members 得到，不进 token。
import jwt from "jsonwebtoken";
import tcb from "@cloudbase/node-sdk";

const db = tcb.init({ env: process.env.WISEBITE_ENV_ID }).rdb();

export async function verifyToken(req, res, next) {
  const raw = (req.headers?.authorization || "").replace(/^Bearer\s+/i, "");
  let claims;
  try {
    claims = jwt.verify(raw, process.env.WISEBITE_JWT_SECRET);
  } catch {
    return res.status(401).json({ code: "UNAUTHORIZED" });
  }
  if (!claims?.openid) return res.status(401).json({ code: "UNAUTHORIZED" });
  const { data } = await db.from("members")
    .select("family_id").eq("openid", claims.openid).limit(1);
  if (!data?.length) return res.status(403).json({ code: "FORBIDDEN", message: "家庭尚未初始化" });
  req.auth = { openid: claims.openid, family_id: data[0].family_id };
  next();
}
