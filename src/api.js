export async function api(path, method = "GET", data) {
  const response = await fetch("/api/" + path, {
    method,
    headers: data ? { "Content-Type": "application/json" } : {},
    body: data ? JSON.stringify(data) : undefined,
  });
  if (response.status === 204) return null;
  const result = await response
    .json()
    .catch(() => ({ error: "工作台连接中断" }));
  if (!response.ok || result.error) throw new Error(result.error || "请求失败");
  return result;
}
