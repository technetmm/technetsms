/*
  Warnings:

  - You are about to drop the column `auth` on the `PushSubscription` table. All the data in the column will be lost.
  - You are about to drop the column `endpoint` on the `PushSubscription` table. All the data in the column will be lost.
  - You are about to drop the column `p256dh` on the `PushSubscription` table. All the data in the column will be lost.
  - A unique constraint covering the columns `[token]` on the table `PushSubscription` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `token` to the `PushSubscription` table without a default value. This is not possible if the table is not empty.

*/
-- DropIndex
DROP INDEX "PushSubscription_endpoint_key";

-- AlterTable
ALTER TABLE "PushSubscription" DROP COLUMN "auth",
DROP COLUMN "endpoint",
DROP COLUMN "p256dh",
ADD COLUMN     "token" TEXT NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "PushSubscription_token_key" ON "PushSubscription"("token");
