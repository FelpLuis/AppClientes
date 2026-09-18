import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { config } from '../config/config';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { OtpService } from './otp.service';
import { TokensService } from './tokens.service';

@Module({
  imports: [
    JwtModule.registerAsync({
      useFactory: () => ({
        secret: config().JWT_SECRET,
        signOptions: { expiresIn: config().JWT_ACCESS_TTL, issuer: 'updown-app' },
        verifyOptions: { issuer: 'updown-app' },
      }),
      global: true,
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, OtpService, TokensService],
  exports: [AuthService, TokensService],
})
export class AuthModule {}
