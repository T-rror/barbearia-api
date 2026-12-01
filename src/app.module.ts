import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthModule } from './auth/auth.module';
import { AppointmentModule } from './appointment/appointment.module';
import { PrismaModule } from './prisma/prisma.module';
import { WorkspacesController } from './workspaces/workspaces.controller';
import { CatalogController } from './catalog/catalog.controller';
import { AuthGuard } from './auth/auth.guard';

@Module({
  imports: [AuthModule, AppointmentModule, PrismaModule],
  controllers: [CatalogController, WorkspacesController],
  providers: [
    {
      provide: APP_GUARD,
      useClass: AuthGuard,
    },
  ],
})
export class AppModule {}
