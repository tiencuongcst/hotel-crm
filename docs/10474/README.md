# 10474 – Staff Meals | Nhóm tổng hợp báo cáo
## Phạm vi
- Nhóm báo cáo độc lập với cấu hình/đăng ký và phân công 10472/10473. Chỉ seed GD / OFFICE / Office (thứ tự 1) với 3 thành viên GDOP, GDAC, GDSM. Các bộ phận tiếp tục báo riêng, không hợp nhất quyền, không chuyển nhân viên giữa bộ phận.
- Không cấu hình tự động các BU/nhóm khác. Bộ phận chưa gán hiển thị "Không gộp"; không phải không có cơm. Không tác động các flags cơm, phân ca, người phụ trách hoặc liên kết bếp. Khi xây báo cáo, Office là dòng tổng hợp ba bộ phận, không cộng thêm các dòng thành viên vào tổng BU; trưa/tối tách riêng. Chưa triển khai số suất/report/Telegram. Chưa tự chốt nhóm tổng hợp riêng DE/TM.
- UI tại danh mục Bộ phận: khối thu gọn Nhóm tổng hợp báo cáo suất cơm, thêm/sửa mã nhóm/tên/thứ tự/trạng thái, cột Nhóm báo cáo trong từng bộ phận. Chọn nhóm thuộc chính BU hoặc bỏ nhóm. Mã BU+mã nhóm không đổi; không xóa. Ngừng nhóm bị chặn nếu còn bộ phận hiện hành. Nhóm bỏ/đổi hiệu lực ngay tại lúc lưu (timestamp server), giữ phiên bản cũ; audit ghi tên trước/sau nếu đổi tên. Báo cáo lịch sử tương lai phải dùng snapshot/phiên bản hiệu lực, không gán lại Office cho các kỳ cũ.
- Thêm 3 bảng staff_meal_report_groups, staff_meal_report_group_memberships, staff_meal_report_group_audit_logs; PK bu_code+group_code; FK BU/department; current unique BU+department; service-only RLS/ACL, audit cấm update/delete, expected-slot chống stale, advisory lock. API mới dùng systemSetupAccess catalog và DB helper 10473; giữ nguyên quyền và role, API/RPC 10472/10473.
## Baseline
Local tgp-erp-main(4) + 10472 + 10473 (GM xác nhận commit); chỉ CatalogSetup.tsx thay thế, byte SHA gốc khớp ZIP 10473, còn lại file mới. Không đọc Git main live. Trước chép patch, đối chiếu BASE_SHA256.txt từ root main; khác hash thì dừng kiểm tra.
## Triển khai
1. Supabase SQL Editor chạy một lần supabase/migrations/20270101093000_10474_staff_meal_report_groups.sql. Preflight yêu cầu helper 10473 và 3 bộ phận GDOP/GDAC/GDSM đang hoạt động. Không chạy lại migration 10472/10473.
2. Chạy supabase/tests/10474_staff_meal_report_groups_verify.sql. Kỳ vọng rpc_exists/rpc_acl_ok/rls_ok/table_acl_ok=true; active_report_groups=1; active_groups=GD|OFFICE; office_departments=GDAC; GDOP; GDSM; current_memberships=3; membership_overlaps=0; audit_rows=4. Các cột 10472/10473 giữ nguyên trước run (current_responsibilities có thể khác 0 vì GM đã có thể phân công).
3. Copy đúng frontend/,supabase/,docs/ vào repository, chỉ thay đúng file. Commit "10474 - Staff meal report groups". Vercel deploy.
4. UAT: danh mục Bộ phận bu=GD thấy Office và 3 bộ phận; người phụ trách vẫn riêng. Mở nhóm, tạo thử nhóm khác, chuyển bộ phận rồi chuyển về Office; reload thấy đúng, audit tăng, không thay người phụ trách. Cấm chọn nhóm BU khác; ngừng nhóm có thành viên bị chặn; read-only không có thao tác sửa. Test desktop/mobile, 10472/10473 cột và đường lưu vẫn hoạt động.
5. Read-only audit: SELECT * FROM public.staff_meal_report_group_audit_logs ORDER BY audit_id DESC LIMIT 30;
## QA và giới hạn
- TypeScript PASS (Node 24 local; project Node 22).
- Focused 33/33, gồm 3 test mới; full snapshot trước 373/390, sau 376/393, cùng 17 tên test fail baseline. Không đại diện full Git main live.
- PGlite applied 10472 + 10473 + 10474; 3 người phụ trách bộ phận giả lập đã tồn tại trước 10474. PASS seed, non-overlap, unique composite BU, history, view/edit, inactive/group-in-use, stale conflict, RLS/ACL, audit immutable, hash master/role/assignment/link unchanged. Fixture chỉ chạy local; npm @electric-sql/pglite trong thư mục riêng, node fixture.mjs <migration10472> <migration10473> <migration10474> <verify10474>.
- Chưa SQL live, Vercel build, browser/visual UAT. Không công bố full PASS.
## Rollback
Revert commit UI nếu cần, giữ bảng/nhóm và audit. Không xóa lịch sử, không seed lại. Sau khi thống nhất có thể revoke EXECUTE write RPC cho service_role nếu cần chặn ghi.
