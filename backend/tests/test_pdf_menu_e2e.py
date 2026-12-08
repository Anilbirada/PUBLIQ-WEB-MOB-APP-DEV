import os
import sys
import tempfile
import pymupdf
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.main import app
from app.core.database import SessionLocal
from app.models import MenuCategory, MenuItem, MenuPdfDocument


def _build_temp_food_pdf(path: str) -> None:
    doc = pymupdf.open()
    page = doc.new_page()
    page.insert_text(
        (72, 72),
        "STARTERS\nPaneer Tikka\nFull\n320\nChicken Tandoori\nHalf\n410\n",
        fontsize=12,
    )
    doc.save(path)
    doc.close()


def test_bar_pdf_published_and_food_pdf_separated():
    with TestClient(app) as client:
        res = client.get("/api/v1/menu/pdf/active")
        assert res.status_code == 200
        data = res.json()
        assert data["bar"] is not None
        assert data["bar"]["original_filename"] == "PUBLIQ_Menu 2.pdf"
        assert data["bar"]["page_count"] == 8
        assert data["bar"]["active_items_count"] == 143

        # Bar PDF file streams cleanly
        bar_file_res = client.get("/api/v1/menu/pdf/file/BAR")
        assert bar_file_res.status_code == 200
        assert bar_file_res.headers["content-type"] == "application/pdf"
        assert bar_file_res.content[:4] == b"%PDF"

        # Food PDF must stream its own distinct 4-page PDF (never the Bar PDF)
        assert data["food"] is not None
        assert data["food"]["page_count"] == 4
        assert data["food"]["active_items_count"] == 211
        food_file_res = client.get("/api/v1/menu/pdf/file/FOOD")
        assert food_file_res.status_code == 200
        assert food_file_res.headers["content-type"] == "application/pdf"
        assert food_file_res.content[:4] == b"%PDF"
        assert food_file_res.content != bar_file_res.content


def test_menu_endpoint_has_exact_bar_pdf_prices_and_no_images():
    with TestClient(app) as client:
        res = client.get("/api/v1/menu")
        assert res.status_code == 200
        categories = res.json()
        assert len(categories) == 30  # 20 FOOD + 10 BAR

        items_by_name = {}
        for cat in categories:
            assert cat["menu_type"] in ("FOOD", "BAR")
            assert cat["image_url"] is None
            for item in cat["items"]:
                assert item["image_url"] is None
                items_by_name[item["name"]] = item

        assert "BUDWEISER MAGNUM BEER" in items_by_name
        bud = items_by_name["BUDWEISER MAGNUM BEER"]
        bud_prices = {v["name"]: round(bud["base_price"] + v["price_delta"], 2) for v in bud["variants"]}
        assert bud_prices["500 ml CAN"] == 270.0
        assert bud_prices["650 ml BTL"] == 340.0

        assert "JAGERMEISTER" in items_by_name
        jag = items_by_name["JAGERMEISTER"]
        jag_prices = {v["name"]: round(jag["base_price"] + v["price_delta"], 2) for v in jag["variants"]}
        assert jag_prices["50 ml BTL"] == 455.0
        assert jag_prices["750 ml BTL"] == 4810.0

        assert "CHICKEN BUTTER MASALA" in items_by_name
        assert items_by_name["CHICKEN BUTTER MASALA"]["base_price"] == 300.0
        assert "PANEER BUTTER MASALA" in items_by_name
        assert items_by_name["PANEER BUTTER MASALA"]["base_price"] == 220.0
        assert "TANDOORI CHICKEN" in items_by_name
        tc = items_by_name["TANDOORI CHICKEN"]
        tc_prices = {v["name"]: round(tc["base_price"] + v["price_delta"], 2) for v in tc["variants"]}
        assert tc_prices["Half"] == 280.0
        assert tc_prices["Full"] == 550.0

        # Old dummy food items must not be active
        assert "Hyderabadi Dum Biryani" not in items_by_name


def test_admin_food_pdf_upload_extract_edit_and_cleanup():
    with tempfile.NamedTemporaryFile(suffix=".pdf", delete=False) as tmp:
        tmp_path = tmp.name
    _build_temp_food_pdf(tmp_path)

    uploaded_doc_id = None
    try:
        with TestClient(app) as client:
            with open(tmp_path, "rb") as f:
                up_res = client.post(
                    "/api/v1/menu/pdf/upload",
                    data={"menu_type": "FOOD", "uploaded_by": "Pytest"},
                    files={"file": ("test-food-menu.pdf", f, "application/pdf")},
                )
            assert up_res.status_code == 200
            payload = up_res.json()
            uploaded_doc_id = payload["document"]["id"]
            assert payload["stats"]["total_extracted"] == 2
            drafts = payload["drafts"]
            assert drafts[0]["item_name"] == "Paneer Tikka"
            assert drafts[0]["price"] == 320.0

            # Edit draft item price
            edit_res = client.put(
                f"/api/v1/menu/pdf/drafts/items/{drafts[0]['id']}",
                json={"price": 335.0, "is_veg": True},
            )
            assert edit_res.status_code == 200
            assert edit_res.json()["item"]["price"] == 335.0
    finally:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)
        if uploaded_doc_id:
            with SessionLocal() as db:
                doc = db.query(MenuPdfDocument).filter(MenuPdfDocument.id == uploaded_doc_id).first()
                if doc:
                    if os.path.exists(doc.file_path):
                        os.remove(doc.file_path)
                    db.delete(doc)
                    db.commit()
