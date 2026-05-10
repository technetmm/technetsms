import createNextIntlPlugin from "next-intl/plugin";
import type { NextConfig } from "next";

const withNextIntl = createNextIntlPlugin("./i18n/request.ts");

const nextConfig: NextConfig = {
  output: "standalone",
  reactCompiler: true,
  experimental: {
    authInterrupts: true,
  },
  redirects() {
    return [
      {
        source: "/school",
        destination: "/school/dashboard",
        permanent: true,
      },
      {
        source: "/platform",
        destination: "/platform/dashboard",
        permanent: true,
      },
      {
        source: "/teacher",
        destination: "/teacher/dashboard",
        permanent: true,
      },
      {
        source: "/student",
        destination: "/student/dashboard",
        permanent: true,
      },
      {
        source: "/:locale(en|my)/school",
        destination: "/:locale/school/dashboard",
        permanent: true,
      },
      {
        source: "/:locale(en|my)/platform",
        destination: "/:locale/platform/dashboard",
        permanent: true,
      },
      {
        source: "/:locale(en|my)/teacher",
        destination: "/:locale/teacher/dashboard",
        permanent: true,
      },
      {
        source: "/:locale(en|my)/student",
        destination: "/:locale/student/dashboard",
        permanent: true,
      },
      {
        source: "/:locale(en|my)/school/reporting/attendance",
        destination: "/:locale/school/reporting",
        permanent: true,
      },
    ];
  },
};

export default withNextIntl(nextConfig);
