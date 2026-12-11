import { spawn, ChildProcess } from 'child_process'
import { createServer } from 'net'
import { expect } from 'chai'
import { after, afterEach, before, beforeEach, describe, it } from 'mocha'
import RedisClient, { RedisConfInstance } from '../../src'

async function availablePort (): Promise<number> {
  const server = createServer()
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address() as { port: number }
  await new Promise<void>(resolve => server.close(() => resolve()))
  return address.port
}

const username = 'acl-user'
const password = 'test-password:@/123'
const modes: Array<{ name: string; credentials: Partial<RedisConfInstance> }> = [
  { name: 'no authentication', credentials: {} },
  { name: 'password only', credentials: { password } },
  { name: 'username and password', credentials: { username, password } },
]

modes.forEach(({ name, credentials }) => {
  describe(name, function () {
    this.timeout(5000)
    let server: ChildProcess
    let serverExited = false
    let config: RedisConfInstance
    let client: any
    let records: any[][]

    function buildClient (connection: RedisConfInstance) {
      const conf = { configs: { test: connection }, get: () => connection }
      const wrapper = new RedisClient(conf, new Map(), true, 1000, 3, {
        cb: (...args: any[]) => records.push(args),
      })
      // Avoid the base client's recurring refresh timers in these connection tests.
      return wrapper.buildClient('test').client
    }

    before(async () => {
      const port = await availablePort()
      config = { host: '127.0.0.1', port: String(port), ...credentials }
      server = spawn('redis-server', ['-'])
      server.once('exit', () => { serverExited = true })
      const ready = new Promise<void>((resolve, reject) => {
        server.once('error', reject)
        server.once('exit', code => reject(new Error(`Redis exited before ready: ${code}`)))
        server.stdout!.on('data', data => {
          if (data.toString().includes('Ready to accept connections')) resolve()
        })
      })
      server.stdin!.end(`${[
        'bind 127.0.0.1', `port ${port}`, 'save ""', 'appendonly no',
        ...(credentials.username && credentials.password
          ? [
            'user default off',
            `user ${credentials.username} on >${JSON.stringify(credentials.password)} ~* &* +@all`,
          ]
          : credentials.password
            ? [`requirepass ${JSON.stringify(credentials.password)}`]
            : []),
      ].join('\n')}\n`)
      await ready
    })

    beforeEach(() => {
      records = []
      client = buildClient(config)
    })

    afterEach(() => {
      if (client) {
        client.on('error', () => {})
        client.end(true)
      }
    })

    after(async () => {
      if (server && server.pid && !serverExited && !server.killed) {
        await new Promise<void>(resolve => {
          server.once('exit', () => resolve())
          server.kill()
        })
      }
    })

    it('executes queued Promise commands and preserves command callbacks', async () => {
      expect(await client.set('auth-test', 'value')).equal('OK')
      expect(await client.GET('auth-test')).equal('value')
      expect(records).deep.equal([
        ['set', ['auth-test', 'value'], 'OK'],
        ['get', ['auth-test'], 'value'],
      ])
    })

    it('preserves multi/exec callbacks', async () => {
      const replies = await new Promise((resolve, reject) => {
        client.multi([['set', 'multi-test', 'value'], ['get', 'multi-test']])
          .exec((err: Error | null, result: any[]) => err ? reject(err) : resolve(result))
      })
      expect(replies).deep.equal(['OK', 'value'])
      expect(records[0][0]).equal('multi')
    })

    it('reconnects with the same credentials', async () => {
      await client.set('reconnect-test', 'value')
      const ready = new Promise<void>((resolve, reject) => {
        client.once('ready', resolve)
        client.once('error', reject)
      })
      client.stream.destroy()
      await ready
      expect(await client.get('reconnect-test')).equal('value')
      expect(records.map(record => record[0])).deep.equal(['set', 'get'])
    })

    it('preserves Promise-based quit', async () => {
      expect(await client.quit()).equal('OK')
    })

    if (credentials.password) {
      it('rejects an incorrect password', async () => {
        await client.quit()
        client = buildClient({ ...config, password: 'wrong-password' })
        const error = await new Promise<Error>(resolve => client.on('error', resolve))
        expect(error.message).contain('WRONGPASS')
      })
    }

    if (credentials.username) {
      it('rejects an incorrect username', async () => {
        await client.quit()
        client = buildClient({ ...config, username: 'wrong-user' })
        const error = await new Promise<Error>(resolve => client.on('error', resolve))
        expect(error.message).contain('WRONGPASS')
      })
    }
  })
})
