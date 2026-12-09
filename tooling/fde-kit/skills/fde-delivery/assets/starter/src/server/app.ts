import 'reflect-metadata'
import { ArgumentsHost, Catch, HttpException, Module, type ExceptionFilter } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { PrismaClient, Prisma } from '@prisma/client'
import type { Request, Response, NextFunction } from 'express'
import { ZodError } from 'zod'
import { AuthController } from './auth.controller.js'
import { IamController } from './iam.controller.js'
import { WorkflowController } from './workflow.controller.js'
import { MiniController, type MiniIdentityConfig } from './mini.controller.js'

@Catch()
class ApiErrors implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>()
    if (error instanceof HttpException) return response.status(error.getStatus()).json({ message: error.message })
    if (error instanceof ZodError) return response.status(400).json({ message: error.issues.map(issue => `${issue.path.join('.')}: ${issue.message}`).join('；') })
    if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2002', 'P2028', 'P2034', 'P1008'].includes(error.code)) return response.status(409).json({ message: '数据冲突或正在处理，请刷新确认状态后重试' })
    console.error('API_ERROR', error instanceof Error ? error.name : 'unknown')
    return response.status(500).json({ message: '服务暂时不可用，请稍后重试' })
  }
}

export async function createApp(db: PrismaClient, allowedOrigin: string, identity: MiniIdentityConfig | null = null) {
  @Module({ controllers: [AuthController, IamController, WorkflowController, MiniController], providers: [{ provide: 'DB', useValue: db }, { provide: 'MINI_IDENTITY', useValue: identity }] })
  class AppModule {}
  const app = await NestFactory.create(AppModule, { logger: false })
  app.use((request: Request, response: Response, next: NextFunction) => {
    response.setHeader('Cache-Control', 'no-store')
    response.setHeader('X-Content-Type-Options', 'nosniff')
    response.setHeader('Referrer-Policy', 'no-referrer')
    const nativeIdentityExchange = request.path === '/api/mini/session'
    const bearer = /^Bearer [a-f0-9]{64}$/.test(request.headers.authorization ?? '')
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method) && !nativeIdentityExchange && !bearer && request.headers.origin !== allowedOrigin) return response.status(403).json({ message: '请求来源不受信任' })
    next()
  })
  app.useGlobalFilters(new ApiErrors())
  return app
}
