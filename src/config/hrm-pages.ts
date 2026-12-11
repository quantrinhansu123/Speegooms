/** Các trang HRM hiển thị trong OMS: slug là đường dẫn OMS (/hcns/<slug>), path là trang tương ứng trên HRM. */
export const hrmPages = [
  { slug: "de-xuat", title: "Đề xuất", path: "/approvals" },
  { slug: "ho-so-nhan-su", title: "Hồ sơ nhân sự", path: "/employees" },
  { slug: "giay-to-cong-ty", title: "Giấy tờ công ty", path: "/giay-to-cong-ty" },
  { slug: "bang-cong-ca-nhan", title: "Bảng công cá nhân", path: "/bang-cong" },
  { slug: "bang-cong", title: "Bảng công", path: "/bang-cong-preview" },
  { slug: "bang-phep", title: "Bảng phép", path: "/bang-phep" },
  { slug: "dang-ky-ca", title: "Đăng ký ca", path: "/dang-ky-ca" },
  { slug: "cham-cong-online", title: "Chấm công online", path: "/cham-cong-online" },
  { slug: "lich-su-cham-cong", title: "Lịch sử chấm công", path: "/lich-su-cham-cong" },
  { slug: "diem-chuyen-can", title: "Điểm chuyên cần", path: "/bang-phat" },
] as const;

export const hrmPageBySlug = (slug: string) => hrmPages.find((page) => page.slug === slug);
