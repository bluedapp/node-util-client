# @blued-core/redis-client

基于 `redis@3.1.2` 的封装，API 与 Redis 保持一致，内置定时更新 Client 能力。

```bash
npm i @blued-core/redis-client
```

## 基本使用

> `cache` 与 `redis-conf` 均为可选组件，可按需用 `Map` 或自定义配置替代。

```typescript
import Cache from '@blued-core/cache'
import { RedisConf } from '@blued-core/redis-conf'
import RedisClient from '@blued-core/redis-client'

const redisConf = new RedisConf({
  redis1: 'XXX',
  redis2: 'XXX',
})

async function main () {
  // v0.2.0 起支持命令回调 cb(command, args, result)
  const redisClient = new RedisClient(redisConf, new Cache(), true, 1000, 3, { cb: console.log })

  const redis1 = () => redisClient.getClient('redis1')
  const redis2 = () => redisClient.getClient('redis2')

  await redis1().set('a', 11)
  await redis1().get('a')
  console.log(await redis1().hmget('hashkey', 'field1', 'field2'))
  console.log(await redis2().zscore('zsetkey', 'values'))
}

main()
```

## 认证连接

`conf.get(key)` 支持返回 `{ host, port, username?, password? }`，不传 `password` 时为无认证连接；同时传 `username` 和 `password` 时使用 Redis 6+ ACL 认证（`AUTH <username> <password>`）。

搭配 `@blued-core/redis-conf@0.1.4+` 使用时，只需在 Qconf 地址节点同级新增 `<name>_password` 节点，无需改动业务代码：

```text
/blued/backend/umem
├── live
│   └── 10.99.0.13:6379
└── live_password          # 支持 username@password 或纯 password
```

- 节点值为 `username@password` 时，按首个 `@` 拆分为 `username` 和 `password`。
- 节点值不含 `@` 时，按纯密码处理；节点不存在或为空时不传认证信息，后续变更会在连接刷新时生效。
- 如使用自定义配置对象，让 `get(key)` 返回 `{ host, port, username?, password? }` 即可。

## 测试

本地安装 `redis-server` 后执行：

```bash
npx mocha -r ts-node/register test/unit/auth.spec.ts
```
