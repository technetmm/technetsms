"use client";

import { useState, useEffect, useMemo } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { Clock, Globe, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "../ui/combobox";

const FALLBACK_TIME_ZONES = [
  "UTC",
  "Asia/Yangon",
  "Asia/Bangkok",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Europe/London",
  "Europe/Paris",
  "America/New_York",
  "America/Los_Angeles",
  "Australia/Sydney",
];

export function TimezoneChange() {
  const { data: session, update, status } = useSession();

  console.log(status);
  const router = useRouter();
  const timeZoneOptions = useMemo(() => {
    if (typeof Intl.supportedValuesOf === "function") {
      const options = Intl.supportedValuesOf("timeZone");
      return options.length > 0 ? options : FALLBACK_TIME_ZONES;
    }
    return FALLBACK_TIME_ZONES;
  }, []);

  const [selectedTimezone, setSelectedTimezone] = useState<string>("");
  const [currentTimezone, setCurrentTimezone] = useState<string>("");
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    // Set current timezone from session or browser
    console.log("session", session);
    const tz =
      session?.user?.timeZone ||
      Intl.DateTimeFormat().resolvedOptions().timeZone;
    setCurrentTimezone(tz);
    setSelectedTimezone(tz);
  }, [session]);

  const handleSave = async () => {
    if (!selectedTimezone || selectedTimezone === currentTimezone) {
      toast.error("Please select a different timezone.");
      return;
    }

    setIsSaving(true);
    try {
      const response = await fetch("/api/user/time-zone", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ timeZone: selectedTimezone }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to update timezone");
      }

      toast.success(`Your timezone has been changed to ${selectedTimezone}.`);

      if (status === "authenticated") {
        update({ timeZone: selectedTimezone });
      }

      // Refresh the session to get updated timezone
      router.refresh();
    } catch (err) {
      console.error("Failed to update timezone:", err);
      toast.error(
        err instanceof Error ? err.message : "Failed to update timezone",
      );
    } finally {
      setIsSaving(false);
    }
  };

  const detectTimezone = () => {
    setIsLoading(true);
    try {
      const browserTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      setSelectedTimezone(browserTimezone);
      toast.success(`Your browser timezone is ${browserTimezone}`);
    } catch {
      toast.error("Could not detect your browser timezone");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Clock className="h-5 w-5" />
            Timezone Settings
          </CardTitle>
          <CardDescription>
            Choose your timezone to see dates and times in your local time
            throughout the application.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Current Timezone Display */}
          <div className="p-4 bg-muted/50 rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <Globe className="h-4 w-4" />
              <span className="text-sm font-medium">Current Timezone</span>
            </div>
            <div className="text-sm text-muted-foreground">
              {currentTimezone}
            </div>
          </div>

          {/* Timezone Selector */}
          <div className="space-y-2">
            <label className="text-sm font-medium">Select Timezone</label>
            <Combobox
              items={timeZoneOptions}
              value={selectedTimezone}
              onValueChange={(value) => setSelectedTimezone(value as string)}
            >
              <ComboboxInput placeholder="Search timezone..." />
              <ComboboxContent>
                <ComboboxEmpty>No timezone found.</ComboboxEmpty>
                <ComboboxList>
                  {(item) => (
                    <ComboboxItem key={item} value={item}>
                      {item}
                    </ComboboxItem>
                  )}
                </ComboboxList>
              </ComboboxContent>
            </Combobox>
          </div>

          {/* Auto-detect Button */}
          <div className="flex flex-col gap-2">
            <Button
              variant="outline"
              onClick={detectTimezone}
              disabled={isLoading}
              className="w-full"
            >
              {isLoading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Detecting...
                </>
              ) : (
                <>
                  <Globe className="mr-2 h-4 w-4" />
                  Auto-detect from browser
                </>
              )}
            </Button>
          </div>

          {/* Save Button */}
          <div className="flex gap-2">
            <Button
              onClick={handleSave}
              disabled={
                isSaving ||
                !selectedTimezone ||
                selectedTimezone === currentTimezone
              }
              className="flex-1"
            >
              {isSaving ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                "Save Changes"
              )}
            </Button>
            <Button
              variant="outline"
              onClick={() => router.back()}
              disabled={isSaving}
            >
              Cancel
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Additional Information */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">About Timezones</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="text-sm text-muted-foreground">
            <p className="mb-2">
              <strong>Why set your timezone?</strong> Your timezone helps us
              display dates and times in your local format throughout the
              application.
            </p>
            <p className="mb-2">
              <strong>Auto-detect:</strong> We can automatically detect your
              browser’s timezone, but you can manually override it if needed.
            </p>
            <p>
              <strong>Impact:</strong> This affects how timetables, deadlines,
              and other time-sensitive information are displayed.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
