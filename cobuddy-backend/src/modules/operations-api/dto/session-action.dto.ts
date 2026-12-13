import { IsString, IsNotEmpty, MaxLength } from 'class-validator';

export class EndSessionDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason: string;
}
