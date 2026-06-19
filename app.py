import os
import xml.etree.ElementTree as ET
import uuid
import json
import logging
from datetime import datetime
import requests
from flask import Flask, jsonify, render_template, request
from bs4 import BeautifulSoup

# Configure logging
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

app = Flask(__name__)

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
CACHE_FILE = "release_notes_cache.json"

def clean_text(text):
    """Clean up whitespace and newlines for text-only representation."""
    if not text:
        return ""
    # Normalize spacing while keeping paragraph breaks reasonable
    lines = [line.strip() for line in text.splitlines()]
    lines = [line for line in lines if line]
    return "\n\n".join(lines)

def parse_release_notes(xml_content):
    """Parse the Atom XML feed and split entry content by h3 elements."""
    try:
        ns = {"atom": "http://www.w3.org/2005/Atom"}
        root = ET.fromstring(xml_content)
        entries_data = []

        for entry in root.findall("atom:entry", ns):
            title_el = entry.find("atom:title", ns)
            date_str = title_el.text.strip() if title_el is not None else "Unknown Date"
            
            updated_el = entry.find("atom:updated", ns)
            updated_iso = updated_el.text.strip() if updated_el is not None else ""
            
            link_el = entry.find("atom:link[@rel='alternate']", ns)
            if link_el is None:
                link_el = entry.find("atom:link", ns)
            base_link = link_el.attrib.get("href", "") if link_el is not None else ""
            
            content_el = entry.find("atom:content", ns)
            content_html = content_el.text if content_el is not None else ""
            
            # Decompose the HTML by <h3> tags
            soup = BeautifulSoup(content_html, "html.parser")
            
            current_type = "Update"
            current_nodes = []
            
            def save_chunk(note_type, nodes):
                chunk_html = "".join([str(n) for n in nodes]).strip()
                if not chunk_html:
                    return None
                
                chunk_soup = BeautifulSoup(chunk_html, "html.parser")
                chunk_text = clean_text(chunk_soup.get_text())
                
                # Try to find specific anchor link if available in the entry
                # e.g., docs link contains #June_17_2026. If the header text matches type, X could link there, 
                # but base_link is good.
                
                return {
                    "id": str(uuid.uuid4()),
                    "date": date_str,
                    "iso_date": updated_iso,
                    "type": note_type,
                    "content_html": chunk_html,
                    "content_text": chunk_text,
                    "link": base_link
                }

            chunks = []
            for child in soup.contents:
                if child.name == 'h3':
                    # Save the previous chunk if accumulated nodes exist
                    if current_nodes:
                        chunk = save_chunk(current_type, current_nodes)
                        if chunk:
                            chunks.append(chunk)
                    current_type = child.get_text().strip()
                    current_nodes = []
                elif child.name is not None or str(child).strip():
                    current_nodes.append(child)
            
            # Save the final chunk
            if current_nodes:
                chunk = save_chunk(current_type, current_nodes)
                if chunk:
                    chunks.append(chunk)
            
            # If no chunks were successfully created but there is raw text, create a generic chunk
            if not chunks and content_html.strip():
                chunk = save_chunk("Update", soup.contents)
                if chunk:
                    chunks.append(chunk)
            
            entries_data.extend(chunks)
            
        return entries_data
    except Exception as e:
        logger.error(f"Error parsing XML content: {e}")
        raise

def get_release_notes(force_refresh=False):
    """Retrieve release notes, from cache or by fetching the external XML feed."""
    # Check if cache exists and is valid
    if not force_refresh and os.path.exists(CACHE_FILE):
        try:
            with open(CACHE_FILE, "r", encoding="utf-8") as f:
                cache_data = json.load(f)
                logger.info("Serving release notes from cache.")
                return cache_data
        except Exception as e:
            logger.warning(f"Failed to read cache file: {e}. Refetching feed.")

    # Fetch feed
    logger.info(f"Fetching release notes from Google Cloud feed: {FEED_URL}")
    try:
        response = requests.get(FEED_URL, timeout=15)
        response.raise_for_status()
        
        parsed_notes = parse_release_notes(response.content)
        
        # Save cache
        cache_data = {
            "last_updated": datetime.now().isoformat(),
            "notes": parsed_notes
        }
        
        with open(CACHE_FILE, "w", encoding="utf-8") as f:
            json.dump(cache_data, f, ensure_ascii=False, indent=2)
            
        logger.info("Successfully fetched and cached release notes.")
        return cache_data
    except Exception as e:
        logger.error(f"Failed to fetch or parse release notes: {e}")
        # If fetch fails but cache exists, fall back to cache
        if os.path.exists(CACHE_FILE):
            try:
                with open(CACHE_FILE, "r", encoding="utf-8") as f:
                    cache_data = json.load(f)
                    cache_data["error_fallback"] = True
                    cache_data["error_message"] = str(e)
                    logger.warning("Fetch failed. Falling back to cached data.")
                    return cache_data
            except Exception:
                pass
        raise e

@app.route("/")
def index():
    return render_template("index.html")

@app.route("/api/release-notes")
def api_release_notes():
    force_refresh = request.args.get("refresh", "false").lower() == "true"
    try:
        data = get_release_notes(force_refresh=force_refresh)
        return jsonify(data)
    except Exception as e:
        return jsonify({
            "error": True,
            "message": f"Failed to retrieve release notes: {str(e)}"
        }), 500

if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=True)
