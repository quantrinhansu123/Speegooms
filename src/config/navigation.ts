import {
  Briefcase,
  Compass,
  FileCheck2,
  Handshake,
  Globe2,
  Flag,
  CircleDollarSign,
  LayoutDashboard,
  Megaphone,
  Settings2,
  Truck,
  Warehouse,
  UserCog,
  Users,
  Wallet,
  ChartNoAxesCombined,
  BookOpen,
  Stamp,
  Target,
  Coins,
  GraduationCap,
  KeyRound,
} from "lucide-react";
import { hrmPages } from "@/config/hrm-pages";
import type { NavGroup } from "@/types/navigation";

const globalSalesSections = [
  { title: "Mess", path: "mess" },
  { title: "Khách tiềm năng", path: "tiem-nang" },
  { title: "Báo giá (RFQ)", path: "rfq" },
  { title: "Hợp đồng", path: "hop-dong" },
  { title: "Data khách hàng", path: "data-lanh" },
];

/**
 * Cấu trúc module theo sơ đồ tổ chức SpeeGo (cơ cấu Ban GĐ 27/10/2026).
 * Thêm phòng/nhóm mới tại đây; Sidebar và Breadcrumb tự cập nhật.
 */
export const navigation: NavGroup[] = [
  {
    label: "Bán hàng",
    items: [
      {
        title: "CRM & Sales",
        href: "/crm",
        icon: Handshake,
        children: [
          { title: "Mess", href: "/crm/mess" },
          { title: "Khách hàng tiềm năng", href: "/crm/tiem-nang" },
          { title: "Lead", href: "/crm/leads" },
          { title: "Khách hàng", href: "/crm/khach-hang" },
          { title: "RFQ", href: "/crm/rfq" },
          { title: "Báo giá", href: "/crm/bao-gia" },
          { title: "Hợp đồng và cọc", href: "/crm/hop-dong" },
        ],
      },
    ],
  },
  {
    label: "Phòng ban",
    items: [
      {
        title: "Marketing",
        href: "/marketing",
        icon: Megaphone,
        children: [
          { title: "Tổng quan Marketing", href: "/marketing" },
          { title: "Giao việc", href: "/marketing/giao-viec" },
          { title: "Báo cáo thực hiện", href: "/marketing/bao-cao-thuc-hien" },
          { title: "Báo cáo MKT", href: "/marketing/bao-cao-mkt" },
          { title: "Tổng hợp KPI", href: "/marketing/tong-hop-kpi" },
          { title: "Chiến dịch", href: "/marketing/chien-dich" },
          { title: "Nguồn lead & chuyển đổi", href: "/marketing/hieu-qua-nguon" },
          { title: "Phản hồi từ Sales", href: "/marketing/phan-hoi" },
          { title: "Organic / Content", href: "/marketing/organic-content" },
          { title: "Ads & Performance", href: "/marketing/ads-performance" },
          { title: "SEO", href: "/marketing/seo" },
        ],
      },
      {
        title: "Sale Việt Nam",
        href: "/sale-viet-nam",
        icon: Briefcase,
        children: [
          { title: "Mess", href: "/sale-viet-nam/mess" },
          { title: "Khách tiềm năng", href: "/sale-viet-nam/tiem-nang" },
          { title: "Báo giá (RFQ)", href: "/sale-viet-nam/rfq" },
          { title: "Hợp đồng", href: "/sale-viet-nam/hop-dong" },
          { title: "Sales MKT Intern", href: "/sale-viet-nam/sales-mkt-intern" },
          { title: "Data khách hàng", href: "/sale-viet-nam/data-lanh" },
        ],
      },
      {
        title: "Sale Global",
        href: "/sale-global",
        icon: Globe2,
        children: globalSalesSections.map(({ title, path }) => ({ title, href: `/sale-global/${path}` })),
      },
      {
        title: "Sale Mỹ",
        href: "/sale-my",
        icon: Flag,
        children: [
          { title: "Tổng quan Sale Mỹ", href: "/sale-my" },
          ...globalSalesSections.map(({ title, path }) => ({ title, href: `/sale-my/${path}` })),
        ],
      },
      { title: "Báo cáo Sale", href: "/bao-cao-sale", icon: ChartNoAxesCombined },
      { title: "Giao mục tiêu", href: "/giao-muc-tieu", icon: Target },
      {
        title: "Sourcing",
        href: "/van-hanh/sourcing-bao-gia",
        icon: Compass,
        children: [
          { title: "Sourcing – Báo giá", href: "/van-hanh/sourcing-bao-gia" },
          { title: "Hợp đồng", href: "/van-hanh/don-hang" },
          { title: "Nguồn hàng-xưởng", href: "/van-hanh/nha-cung-cap" },
          { title: "Đơn mua xưởng", href: "/van-hanh/po" },
        ],
      },
      {
        title: "Vận hành",
        href: "/van-hanh",
        icon: Truck,
        children: [
          { title: "Logistics – Báo giá", href: "/van-hanh/logistics-bao-gia" },
          { title: "Báo cáo Vận hành", href: "/van-hanh/bao-cao" },
          { title: "Hợp đồng", href: "/van-hanh/don-hang" },
          { title: "Logistics – Lô hàng", href: "/van-hanh/logistics" },
          { title: "Chứng từ", href: "/van-hanh/chung-tu" },
        ],
      },
      {
        title: "Fulfillment",
        href: "/fulfillment",
        icon: Warehouse,
        children: [
          { title: "Tổng quan kho", href: "/fulfillment" },
          { title: "Nhập kho", href: "/fulfillment/nhap-kho" },
          { title: "Tồn kho", href: "/fulfillment/ton-kho" },
          { title: "Pick / Pack", href: "/fulfillment/pick-pack" },
          { title: "Giao hàng & POD", href: "/fulfillment/giao-hang" },
          { title: "Hỏi tình trạng đơn", href: "/fulfillment/hoi-tinh-trang" },
        ],
      },
      {
        title: "Kế toán",
        href: "/ke-toan",
        icon: Wallet,
        children: [
          { title: "Hợp đồng", href: "/ke-toan/hop-dong" },
          { title: "Tài chính vận hành", href: "/ke-toan" },
          { title: "Đề nghị thanh toán", href: "/ke-toan/de-nghi-thanh-toan" },
          { title: "Duyệt thanh toán", href: "/ke-toan/duyet-thanh-toan" },
          { title: "Công nợ", href: "/ke-toan/cong-no" },
          { title: "Quyết toán hợp đồng", href: "/ke-toan/quyet-toan" },
          { title: "Thu chi & đối soát", href: "/ke-toan/thu-chi" },
          { title: "Báo cáo theo KH, tháng & sale", href: "/ke-toan/bao-cao" },
          { title: "Báo cáo dòng tiền", href: "/ke-toan/dong-tien" },
          { title: "Lương & chi phí nội bộ", href: "/ke-toan/luong-chi-phi" },
          { title: "Đối trừ nội bộ", href: "/ke-toan/doi-tru-noi-bo" },
        ],
      },
      {
        title: "Kế toán Mỹ",
        href: "/ke-toan-my",
        icon: CircleDollarSign,
        children: [
          { title: "Đề nghị xác nhận tiền về", href: "/ke-toan-my/xac-nhan-tien-ve" },
          { title: "Đề nghị chuyển tiền", href: "/ke-toan-my/chuyen-tien" },
        ],
      },
      {
        title: "Khiếu nại",
        href: "/khieu-nai",
        icon: FileCheck2,
      },
      {
        title: "Đề xuất",
        href: "/de-xuat",
        icon: Stamp,
      },
      {
        title: "Hành chính nhân sự",
        href: "/hcns",
        icon: UserCog,
        children: hrmPages.map(({ title, slug }) => ({ title, href: `/hcns/${slug}` })),
      },
      { title: "Pháp chế", href: "/phap-che", icon: FileCheck2, children: [
        { title: "Hồ sơ cần rà soát", href: "/phap-che" },
        { title: "Yêu cầu ý kiến pháp lý", href: "/phap-che/yeu-cau" },
      ] },
      { title: "Đào tạo", href: "/dao-tao", icon: GraduationCap, children: [
        { title: "Chương trình đào tạo", href: "/dao-tao/chuong-trinh" },
        { title: "Tài liệu đào tạo", href: "/dao-tao/tai-lieu" },
      ] },
    ],
  },
  {
    label: "Hệ thống",
    items: [
      { title: "Cài đặt", href: "/cai-dat", icon: Settings2 },
      { title: "Tỷ giá", href: "/ty-gia", icon: Coins },
      { title: "Tài khoản WP", href: "/wp-accounts", icon: KeyRound },
    ],
  },
  {
    label: "Điều hành",
    items: [
      { title: "Tổng quan", href: "/dashboard", icon: LayoutDashboard },
      { title: "Reports", href: "/reports", icon: ChartNoAxesCombined },
      { title: "Demo Guide", href: "/demo-guide", icon: BookOpen },
      { title: "COA – Hệ thống & chỉ số", href: "/coa", icon: Compass },
      {
        title: "Khách hàng & Điều phối",
        href: "/khach-hang-dieu-phoi",
        icon: Users,
      },
    ],
  },
];

export interface Crumb {
  title: string;
  href: string;
}

/** Dựng breadcrumb từ pathname dựa trên cây navigation. */
export function getBreadcrumbs(pathname: string): Crumb[] {
  const crumbs: Crumb[] = [{ title: "Trang chủ", href: "/dashboard" }];
  if (pathname === "/tai-khoan") return [...crumbs, { title: "Tài khoản cá nhân", href: pathname }];
  const tracking = pathname.match(/^\/theo-doi-bao-gia\/(vn|global)\/[^/]+$/);
  if (tracking) {
    const base = tracking[1] === "vn" ? "/sale-viet-nam" : "/sale-global";
    return [...crumbs,
      { title: tracking[1] === "vn" ? "Sale Việt Nam" : "Sale Global", href: base },
      { title: "Khách tiềm năng", href: `${base}/tiem-nang` },
      { title: "Theo dõi chi tiết", href: pathname },
    ];
  }
  for (const group of navigation) {
    for (const item of group.items) {
      const child = item.children?.find((c) => c.href === pathname);
      if (child) {
        if (child.href !== item.href) crumbs.push({ title: item.title, href: item.href });
        crumbs.push(child);
        return crumbs;
      }
      // Trang chi tiết (ví dụ /crm/leads/MS-...) nằm dưới một mục con
      const parent = item.children?.filter((c) => pathname.startsWith(`${c.href}/`)).sort((a, b) => b.href.length - a.href.length)[0];
      if (parent) {
        if (parent.href !== item.href) crumbs.push({ title: item.title, href: item.href });
        crumbs.push(parent, { title: "Chi tiết", href: pathname });
        return crumbs;
      }
      if (item.href === pathname || (!item.children && pathname.startsWith(`${item.href}/`))) {
        // "Trang chủ" đã trỏ tới /dashboard, không thêm lần nữa (trùng href gây trùng key ở breadcrumbs).
        if (item.href !== "/dashboard") crumbs.push({ title: item.title, href: item.href });
        if (item.href !== pathname) crumbs.push({ title: "Chi tiết", href: pathname });
        return crumbs;
      }
    }
  }
  return crumbs;
}

/** Mọi href trong navigation (dùng cho generateStaticParams). */
export const allHrefs: string[] = navigation.flatMap((g) =>
  g.items.flatMap((i) => [i.href, ...(i.children?.map((c) => c.href) ?? [])]),
);

/** Tên trang theo pathname (null nếu không thuộc navigation). */
export function findTitle(pathname: string): string | null {
  const last = getBreadcrumbs(pathname).at(-1);
  return last && (last.href === pathname || pathname === "/dashboard") ? last.title : null;
}
