import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import {
  signinDTO,
  signUpDTO,
  ChangePasswordDto,
  RequestPasswordResetDto,
  ResetPasswordDto,
  GoogleSignInDto,
} from './dtos/auth';
import { AuthService } from './auth.service';

import { AuthenticatedRequest } from '../common/types/authenticated-request';

import { Public } from 'src/common/decorators/public.decorator';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('signup')
  async signup(@Body() body: signUpDTO) {
    return this.authService.signup(body);
  }

  @Public()
  @Post('signin')
  async signin(@Body() body: signinDTO) {
    return this.authService.signin(body);
  }

  @Public()
  @Post('google')
  async google(@Body() body: GoogleSignInDto) {
    return this.authService.googleSignIn(body.credential, body.phone);
  }
  @Get('me')
  async me(@Req() req: AuthenticatedRequest) {
    return this.authService.me(req.user.id);
  }

  @Post('change-password')
  async changePassword(
    @Req() req: AuthenticatedRequest,
    @Body() dto: ChangePasswordDto,
  ) {
    return this.authService.changePassword(
      req.user.id,
      dto.currentPassword,
      dto.newPassword,
    );
  }
  @Public()
  @Post('forgot-password')
  async forgotPassword(@Body() dto: RequestPasswordResetDto) {
    return this.authService.requestPasswordReset(dto.email);
  }
  @Public()
  @Post('reset-password')
  async resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto.token, dto.newPassword);
  }

  @Public()
  @Post('check-email')
  async checkemail(@Body('email') email: string) {
    return this.authService.checkEmail(email);
  }
}
