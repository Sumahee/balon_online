import * as documentsHandler from "@/lib/api-handlers/documents";
import * as drawerPricesHandler from "@/lib/api-handlers/drawer-prices";
import * as carbideHandler from "@/lib/api-handlers/carbide";
import { authorizeApi } from "@/lib/api-access";
import * as equipmentHandler from "@/lib/api-handlers/equipment";
import * as shippingHandler from "@/lib/api-handlers/shipping";
import { NextRequest, NextResponse } from "next/server";

import * as plywoodsHandler from "@/lib/api-handlers/plywoods";
import * as postsHandler from "@/lib/api-handlers/posts";
import * as clientsHandler from "@/lib/api-handlers/clients";
import * as commentsHandler from "@/lib/api-handlers/comments";
import * as drawingRequestsHandler from "@/lib/api-handlers/drawing-requests";
import * as uploadHandler from "@/lib/api-handlers/upload";
import * as galleryHandler from "@/lib/api-handlers/gallery";
import * as materialsHandler from "@/lib/api-handlers/materials";
import * as dashboardHandler from "@/lib/api-handlers/dashboard";
import * as usersHandler from "@/lib/api-handlers/users";
import * as drawerHandler from "@/lib/api-handlers/drawer";
import * as authHandler from "@/lib/api-handlers/auth";
import * as purchasesHandler from "@/lib/api-handlers/purchases";

/**
 * ⚡ [Vercel 최상단 가상 API 서버 통합 핸들러]
 *
 * 최상단 /api 폴더에 위치하여 Vercel Serverless Function 가상 API 서버 역할을 수행합니다.
 * Next.js App Router(src/app/api/[[...slug]]/route.ts)에서도 이 핸들러를 공유하여
 * 404 에러 없이 로컬 및 Vercel 배포 환경에서 100% 동일하게 동작합니다.
 */

interface RouteContext {
  params?: Promise<{ slug?: string[] }> | { slug?: string[] };
}

async function resolveDomain(request: Request, context?: RouteContext) {
  const paramsResolved = context?.params ? await context.params : undefined;
  const { slug } = paramsResolved || {};
  if (slug && slug.length > 0) {
    return {
      domain: slug[0],
      subPath: slug.slice(1).join("/"),
    };
  }
  const url = new URL(request.url);
  const segments = url.pathname.replace(/^\/api\/?/, "").split("/").filter(Boolean);
  return {
    domain: segments[0] || "",
    subPath: segments.slice(1).join("/"),
  };
}

export async function GET(request: NextRequest, context?: RouteContext) {
  try {
    const { domain } = await resolveDomain(request, context);
    const denied = await authorizeApi(request, domain);
    if (denied) return denied;

    switch (domain) {
      case "drawer-prices":
        return await drawerPricesHandler.GET(request);
      case "carbide":
        return await carbideHandler.GET(request);
      case "documents":
        return await documentsHandler.GET(request);
      case "quotations":
        return await (await import("@/lib/api-handlers/quotations")).GET(request);
      case "weekly-reports":
        return await (await import("@/lib/api-handlers/weekly-reports")).GET(request);
      case "storage-usage":
        return await (await import("@/lib/api-handlers/storage-usage")).GET(request);
      case "construction-photo":
        return await (await import("@/lib/api-handlers/construction-photo")).GET(request);
      case "equipment":
        return await equipmentHandler.GET(request);
      case "shipping":
        return await shippingHandler.GET(request);
      case "posts":
        return await postsHandler.GET(request);
      case "clients":
        return await clientsHandler.GET(request);
      case "comments":
        return await commentsHandler.GET(request);
      case "drawing-requests":
        return await drawingRequestsHandler.GET(request);
      case "gallery":
        return await galleryHandler.GET(request);
      case "holidays":
        return await (await import("@/lib/api-handlers/holidays")).GET(request);
      case "plywoods":
        return await plywoodsHandler.GET();
      case "materials":
        return await materialsHandler.GET(request);
      case "dashboard":
        return await dashboardHandler.GET();
      case "users":
        return await usersHandler.GET(request);
      case "auth":
        return await authHandler.VERIFY(request);
      case "purchases":
        return await purchasesHandler.GET();
      case "":
        return NextResponse.json({
          success: true,
          message: "Balon Online Virtual API Server (Root /api Active)",
          functionQuota: "1 Serverless Function used for all endpoints",
          endpoints: [
            "/api/posts",
            "/api/clients",
            "/api/comments",
            "/api/drawing-requests",
            "/api/upload",
            "/api/gallery",
            "/api/materials",
            "/api/dashboard",
            "/api/users",
            "/api/drawer/calculate",
          ],
        });
      default:
        return NextResponse.json(
          { success: false, message: `API endpoint '/api/${domain}' not found` },
          { status: 404 }
        );
    }
  } catch (error: any) {
    console.error("[Virtual API Server GET Error]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request: NextRequest, context?: RouteContext) {
  try {
    const { domain, subPath } = await resolveDomain(request, context);
    const denied = await authorizeApi(request, domain);
    if (denied) return denied;

    switch (domain) {
      case "carbide":
        return await carbideHandler.POST(request);
      case "documents":
        return await documentsHandler.POST(request);
      case "equipment":
        return await equipmentHandler.POST(request);
      case "shipping":
        return await shippingHandler.POST(request);
      case "posts":
        return await postsHandler.POST(request);
      case "clients":
        return await clientsHandler.POST();
      case "comments":
        const session = await authHandler.VERIFY(request);
        if (!session.ok) return session;
        const { user } = await session.json();
        const commentBody = await request.json();
        return await commentsHandler.POST(new Request(request.url, { method: "POST", headers: request.headers, body: JSON.stringify({ ...commentBody, author: user.name }) }));
      case "drawing-requests":
        return await drawingRequestsHandler.POST(request);
      case "upload":
        return await uploadHandler.POST(request);
      case "gallery":
        return await galleryHandler.POST(request);
      case "plywoods":
        return await plywoodsHandler.POST(request);
      case "materials":
        return await materialsHandler.POST(request);
      case "auth":
        return new URL(request.url).searchParams.get("action") === "register" ? await authHandler.REGISTER(request) : await authHandler.LOGIN(request);
      case "purchases":
        return await purchasesHandler.POST(request);
      case "weekly-reports":
        return await (await import("@/lib/api-handlers/weekly-reports")).POST(request);
      case "drawer":
        if (subPath === "calculate" || !subPath) {
          return await drawerHandler.POST(request);
        }
        return NextResponse.json({ success: false, message: "Unknown drawer subpath" }, { status: 404 });
      default:
        return NextResponse.json(
          { success: false, message: `API endpoint '/api/${domain}' not found` },
          { status: 404 }
        );
    }
  } catch (error: any) {
    console.error("[Virtual API Server POST Error]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function PUT(request: NextRequest, context?: RouteContext) {
  try {
    const { domain } = await resolveDomain(request, context);
    const denied = await authorizeApi(request, domain);
    if (denied) return denied;

    switch (domain) {
      case "drawer-prices":
        return await drawerPricesHandler.PUT(request);
      case "carbide":
        return await carbideHandler.PUT(request);
      case "documents":
        return await documentsHandler.PUT(request);
      case "equipment":
        return await equipmentHandler.PUT(request);
      case "shipping":
        return await shippingHandler.PUT(request);
      case "posts":
        return await postsHandler.PUT(request);
      case "plywoods":
        return await plywoodsHandler.PUT(request);
      case "purchases":
        return await purchasesHandler.PUT(request);
      case "weekly-reports":
        return await (await import("@/lib/api-handlers/weekly-reports")).PUT(request);
      default:
        return NextResponse.json(
          { success: false, message: `PUT method not supported for '/api/${domain}'` },
          { status: 405 }
        );
    }
  } catch (error: any) {
    console.error("[Virtual API Server PUT Error]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, context?: RouteContext) {
  try {
    const { domain } = await resolveDomain(request, context);
    const denied = await authorizeApi(request, domain);
    if (denied) return denied;

    switch (domain) {
      case "drawing-requests":
        return await drawingRequestsHandler.PATCH(request);
      default:
        return NextResponse.json(
          { success: false, message: `PATCH method not supported for '/api/${domain}'` },
          { status: 405 }
        );
    }
  } catch (error: any) {
    console.error("[Virtual API Server PATCH Error]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, context?: RouteContext) {
  try {
    const { domain } = await resolveDomain(request, context);
    const denied = await authorizeApi(request, domain);
    if (denied) return denied;

    switch (domain) {
      case "documents":
        return await documentsHandler.DELETE(request);
      case "shipping":
        return await shippingHandler.DELETE(request);
      case "posts":
        return await postsHandler.DELETE(request);
      case "gallery":
        return await galleryHandler.DELETE(request);
      case "comments":
        return await commentsHandler.DELETE(request);
      case "purchases":
        return await purchasesHandler.DELETE(request);
      case "weekly-reports":
        return await (await import("@/lib/api-handlers/weekly-reports")).DELETE(request);
      default:
        return NextResponse.json(
          { success: false, message: `DELETE method not supported for '/api/${domain}'` },
          { status: 405 }
        );
    }
  } catch (error: any) {
    console.error("[Virtual API Server DELETE Error]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

