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

## 密码连接

`conf.get(key)` 支持返回 `{ host, port, password? }`，不传 `password` 时为无认证连接。

使用 Qconf 时，在地址节点同级新增 `<name>_password` 节点存放密码（`@blued-core/redis-conf@0.1.2` 仅读取地址，需按下方方式补充读取密码）：

```text
/blued/backend/umem
├── live
│   └── 10.99.0.13:6379
└── live_password          # 节点值直接填密码
```

```typescript
import { Qconf } from '@blued-core/qconf'
import RedisClient from '@blued-core/redis-client'

const redisPaths: Record<string, string> = {
  live: '/blued/backend/umem/live',
}
const qconf = new Qconf(redisPaths)
const redisConf = {
  configs: redisPaths,
  get: (key: string) => ({
    ...qconf.getRedisConf(key),
    password: qconf.getQconfConf(`${redisPaths[key]}_password`) || undefined,
  }),
}

const redisClient = new RedisClient(redisConf, new Map())
// redisClient.getClient('live')
```

密码节点不存在或为空时不传密码，后续新增或修改会在连接刷新时生效。

## 测试

本地安装 `redis-server` 后执行：

```bash
npx mocha -r ts-node/register test/unit/auth.spec.ts
```
