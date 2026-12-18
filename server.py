@app.get("/index.html")
def serve_index_html():
    return FileResponse("index.html")

@app.get("/explore.html")
def serve_explore_html():
    return FileResponse("explore.html")

@app.get("/trips.html")
def serve_trips_html():
    return FileResponse("trips.html")

@app.get("/help.html")
def serve_help_html():
    return FileResponse("help.html")

@app.get("/style.css")
def serve_style_css():
    return FileResponse("style.css", media_type="text/css")
