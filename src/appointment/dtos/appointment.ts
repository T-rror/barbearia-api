import { IsDateString, IsNotEmpty, IsString, Matches } from 'class-validator';

export class CreateAppointmentDto {
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date: string;
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  time: string;
  @IsString()
  @IsNotEmpty()
  service: string;
}
export class CreateAppointmentAdminDto extends CreateAppointmentDto {
  @IsString()
  @IsNotEmpty()
  name: string;
  @IsString()
  @IsNotEmpty()
  phone: string;
}

export class RescheduleAppointmentDto {
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date: string;
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  time: string;
}
