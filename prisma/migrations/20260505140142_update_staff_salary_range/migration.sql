/*
  Warnings:

  - You are about to drop the column `ratePerHour` on the `Staff` table. All the data in the column will be lost.

*/
-- CreateEnum
CREATE TYPE "SalaryRateType" AS ENUM ('PER_SECTION', 'PER_HOUR', 'PER_DAY', 'PER_WEEK', 'PER_MONTH', 'PER_YEAR');

-- AlterTable
ALTER TABLE "Staff" DROP COLUMN "ratePerHour",
ADD COLUMN     "salaryRate" DECIMAL(65,30) NOT NULL DEFAULT 0,
ADD COLUMN     "salaryRateType" "SalaryRateType" NOT NULL DEFAULT 'PER_HOUR';
