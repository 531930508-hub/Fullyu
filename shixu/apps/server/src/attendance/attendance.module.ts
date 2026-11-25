import { Module } from '@nestjs/common';
import { AttendanceService } from './attendance.service';
import { SettlementsService } from './settlement.service';
import { ShiftService } from './shift.service';
import { AttendanceReportService } from './report.service';
import { AttendanceSweeper } from './attendance.sweeper';
import { ScheduleSettingsService } from './schedule-settings.service';

@Module({
  providers: [
    AttendanceService,
    AttendanceSweeper,
    SettlementsService,
    ShiftService,
    AttendanceReportService,
    ScheduleSettingsService
  ],
  exports: [
    AttendanceService,
    SettlementsService,
    ShiftService,
    AttendanceReportService,
    ScheduleSettingsService
  ]
})
export class AttendanceModule {}