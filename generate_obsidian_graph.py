import os
import shutil

OUTPUT_DIR = "Obsidian_Structure_Graph"
IGNORED_DIRS = {
    "node_modules", ".next", "dist", "build", ".git", ".venv", "venv", 
    "__pycache__", ".obsidian", OUTPUT_DIR, "alembic", "coverage"
}
IGNORED_EXTS = {
    ".png", ".jpg", ".jpeg", ".svg", ".ico", ".gif", ".webp", 
    ".mp3", ".mp4", ".sqlite3"
}

def sanitize(path_str):
    if path_str == "" or path_str == ".":
        return "Root"
    return path_str.replace("\\", "_").replace("/", "_")

def get_type_tag(file_path):
    p = file_path.lower()
    tags = []
    if "backend" in p:
        if "schema" in p:
            tags.append("#type/schema")
        elif "model" in p:
            tags.append("#type/model")
        elif "repositor" in p:
            tags.append("#type/repository")
        elif "service" in p:
            tags.append("#type/service")
        elif "api" in p or "route" in p:
            tags.append("#type/api")
        else:
            tags.append("#type/backend")
    elif "frontend" in p:
        if "component" in p:
            tags.append("#type/component")
        elif "page" in p or "view" in p:
            tags.append("#type/page")
        elif "hook" in p:
            tags.append("#type/hook")
        elif "store" in p:
            tags.append("#type/store")
        else:
            tags.append("#type/frontend")
    else:
        tags.append("#type/config")
    
    return " ".join(tags)

def main():
    if os.path.exists(OUTPUT_DIR):
        shutil.rmtree(OUTPUT_DIR)
    os.makedirs(OUTPUT_DIR, exist_ok=True)

    for root, dirs, files in os.walk("."):
        # Filter hidden dirs and ignored dirs
        dirs[:] = [d for d in dirs if not d.startswith(".") and d not in IGNORED_DIRS]
        
        # Calculate relative path
        rel_path = os.path.relpath(root, ".")
        dir_sanitized = sanitize(rel_path)
        dir_node = f"Dir_{dir_sanitized}"
        
        # Directory MD
        dir_md_path = os.path.join(OUTPUT_DIR, f"{dir_node}.md")
        with open(dir_md_path, "w", encoding="utf-8") as f:
            f.write(f"# {dir_node}\n\n")
            if rel_path != "Root" and rel_path != ".":
                parent_path = os.path.dirname(rel_path)
                parent_sanitized = sanitize(parent_path)
                f.write(f"- **Parent:** [[Dir_{parent_sanitized}]]\n\n")
            
            f.write("## Subdirectories\n")
            for d in dirs:
                child_rel = os.path.relpath(os.path.join(root, d), ".")
                child_sanitized = sanitize(child_rel)
                f.write(f"- [[Dir_{child_sanitized}]]\n")
                
            f.write("\n## Files\n")
            
            # Filter files
            valid_files = []
            for file in files:
                if file.startswith("."):
                    continue
                ext = os.path.splitext(file)[1].lower()
                if ext in IGNORED_EXTS:
                    continue
                valid_files.append(file)
                
            for file in valid_files:
                file_rel = os.path.relpath(os.path.join(root, file), ".")
                file_sanitized = sanitize(file_rel)
                f.write(f"- [[File_{file_sanitized}]]\n")
                
                # Generate File MD
                file_node = f"File_{file_sanitized}"
                file_md_path = os.path.join(OUTPUT_DIR, f"{file_node}.md")
                with open(file_md_path, "w", encoding="utf-8") as file_md:
                    file_md.write(f"# {file}\n\n")
                    file_md.write(f"- **Directory:** [[{dir_node}]]\n")
                    file_md.write(f"\n{get_type_tag(file_rel)}\n")

if __name__ == "__main__":
    main()
    print(f"Graph generated successfully in {OUTPUT_DIR}.")
