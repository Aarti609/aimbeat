
import {
  IsInt,
  IsNotEmpty,
  IsString,
  Min,
  MaxLength,
} from 'class-validator';

export class AdjustStockDto {
  @IsInt()
  @Min(0)
  availableStock!: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(250)
  reason!: string;
}
