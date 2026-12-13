import {
  Inject,
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { WINSTON_MODULE_PROVIDER } from 'nest-winston';
import { Logger } from 'winston';

/**
 * Prisma 数据库服务：注册在 @Global 的 PrismaModule 中，业务模块无需重复 import 即可注入
 * Prisma 7 起 client 必须通过驱动适配器连接数据库，这里把 env-loader 派生的 DATABASE_URL 交给 mariadb 适配器
 */
@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor(
    @Inject(WINSTON_MODULE_PROVIDER) private readonly logger: Logger,
  ) {
    // DATABASE_URL 由 config/env-loader 保证已注入（main.ts 首个 import），此处断言非空
    //
    // 性能要点：mariadb 适配器的 normalizeConfig 会把未显式声明的 prepareCacheLength
    // 强制置 0（node_modules/@prisma/adapter-mariadb/dist/index.js L501-517），
    // 等效关闭预编译语句缓存——每条 SQL 执行 = PREPARE + EXECUTE + CLOSE 三轮 DB 往返。
    // 显式声明后命中缓存的查询只需一轮 EXECUTE；压测实测见 docs/性能调优全景.md 第九节。
    const url = new URL(process.env.DATABASE_URL!);
    if (!url.searchParams.has('prepareCacheLength')) {
      url.searchParams.set('prepareCacheLength', '128'); // 缓存 128 条预编译语句（本应用全部查询模型远小于此）
      // [A/B 实验·池容量] 30 连接：验证「连接池串行化」是当前吞吐天花板（10 连接模型预测 ~166 RPS，30 连接应破 400）
      url.searchParams.set('connectionLimit', '30');
      url.searchParams.set('connection_limit', '30'); // 兼容两种参数名，未被识别的会被忽略
    }
    super({ adapter: new PrismaMariaDb(url.toString()) });
  }

  async onModuleInit() {
    await this.$connect();
    this.logger.info('数据库连接成功', { context: PrismaService.name });
  }

  async onModuleDestroy() {
    await this.$disconnect();
    this.logger.info('数据库连接已断开', { context: PrismaService.name });
  }
}
