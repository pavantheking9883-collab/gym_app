import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  type AttendanceCorrectionInput,
  type AttendanceScanInput,
  type AttendanceStaffAssistInput,
  attendanceCorrectionSchema,
  attendanceScanSchema,
  attendanceStaffAssistSchema,
} from '@gym/validation';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { type AuthenticatedRequest, JwtAuthGuard } from '../identity/guards/jwt-auth.guard';
import { MfaGuard, RequiredAuthLevel } from '../identity/guards/mfa.guard';
import { PermissionsGuard } from '../identity/guards/permissions.guard';
import { RequirePermissions } from '../identity/rbac/rbac.decorators';
import { AttendanceService } from './attendance.service';

@Controller('attendance')
@UseGuards(JwtAuthGuard, MfaGuard, PermissionsGuard)
@RequiredAuthLevel('FULL')
export class AttendanceController {
  constructor(@Inject(AttendanceService) private readonly attendanceService: AttendanceService) {}

  @Get('me/qr-token')
  @RequirePermissions('attendance:read_self')
  getMyQrToken(@Req() req: AuthenticatedRequest) {
    return this.attendanceService.issueMemberQrToken(req.user!.gymId, req.user!.userId);
  }

  @Get('me')
  @RequirePermissions('attendance:read_self')
  getMyAttendance(@Req() req: AuthenticatedRequest, @Query('month') month?: string) {
    return this.attendanceService.getMyAttendance(req.user!.gymId, req.user!.userId, month);
  }

  @Post('scan')
  @RequirePermissions('attendance:checkin_assist')
  @HttpCode(HttpStatus.OK)
  scanQr(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe<AttendanceScanInput>(attendanceScanSchema))
    body: AttendanceScanInput,
  ) {
    return this.attendanceService.scanQr(req.user!.gymId, req.user!.userId, body);
  }

  @Post('staff-assist')
  @RequirePermissions('attendance:checkin_assist')
  @HttpCode(HttpStatus.OK)
  staffAssist(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe<AttendanceStaffAssistInput>(attendanceStaffAssistSchema))
    body: AttendanceStaffAssistInput,
  ) {
    return this.attendanceService.staffAssistCheckIn(req.user!.gymId, req.user!.userId, body);
  }

  @Post('corrections')
  @RequirePermissions('attendance:correct')
  @HttpCode(HttpStatus.CREATED)
  correctAttendance(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe<AttendanceCorrectionInput>(attendanceCorrectionSchema))
    body: AttendanceCorrectionInput,
  ) {
    return this.attendanceService.correctAttendance(req.user!.gymId, req.user!.userId, body);
  }

  @Get('report')
  @RequirePermissions('attendance:read')
  getReport(
    @Req() req: AuthenticatedRequest,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('search') search?: string,
  ) {
    return this.attendanceService.listAttendanceReport(req.user!.gymId, {
      ...(from ? { from } : {}),
      ...(to ? { to } : {}),
      ...(search ? { search } : {}),
    });
  }
}
