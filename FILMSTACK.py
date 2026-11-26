import json
import os
import shutil
import sqlite3
import sys
import uuid
from datetime import datetime
from pathlib import Path

PRODUCT_NAME = 'FILMSTACK'
project_dir = Path(__file__).resolve().parent
data_dir = project_dir / f'{PRODUCT_NAME} 数据'
legacy_data_dir = project_dir / 'FilmStack 数据'
if not (data_dir / 'filmstack.sqlite3').is_file() and (legacy_data_dir / 'filmstack.sqlite3').is_file():
    data_dir = legacy_data_dir
APP_DIR = Path(os.environ.get('FILMSTACK_DATA_DIR', data_dir))

# Tcl cannot load scripts directly from some Windows packaged runtimes.
# Copy the matching scripts to the application's local data directory once.
bundled_tcl = Path(sys.base_prefix) / 'tcl'
if 'WindowsApps' in str(bundled_tcl) and (bundled_tcl / 'tcl8.6' / 'init.tcl').exists():
    local_tcl = APP_DIR / 'tcl'
    for name in ('tcl8.6', 'tk8.6'):
        marker = 'init.tcl' if name == 'tcl8.6' else 'tk.tcl'
        if not (local_tcl / name / marker).exists():
            shutil.copytree(bundled_tcl / name, local_tcl / name, dirs_exist_ok=True)
    os.environ['TCL_LIBRARY'] = str(local_tcl / 'tcl8.6')
    os.environ['TK_LIBRARY'] = str(local_tcl / 'tk8.6')

import tkinter as tk
from tkinter import filedialog, messagebox, ttk

from PIL import Image, ImageDraw, ImageFont, ImageOps, ImageTk


DB_PATH = APP_DIR / 'filmstack.sqlite3'
PHOTO_DIR = APP_DIR / 'photos'
SUPPORTED = {'.jpg', '.jpeg', '.png', '.tif', '.tiff', '.webp', '.bmp'}
BACKGROUND = '#f3f4f8'
INK = '#202737'
MUTED = '#7c879c'
ACCENT = '#6265e9'


def open_database():
    APP_DIR.mkdir(parents=True, exist_ok=True)
    PHOTO_DIR.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(DB_PATH)
    db.execute('PRAGMA foreign_keys = ON')
    db.executescript('''
        CREATE TABLE IF NOT EXISTS rolls (
            id TEXT PRIMARY KEY, name TEXT NOT NULL, stock TEXT NOT NULL,
            format TEXT, camera TEXT, lens TEXT, location TEXT, shot_date TEXT,
            lab TEXT, process TEXT, notes TEXT, created_at TEXT NOT NULL,
            cover_id TEXT, sprockets INTEGER NOT NULL DEFAULT 1
        );
        CREATE TABLE IF NOT EXISTS photos (
            id TEXT PRIMARY KEY, roll_id TEXT NOT NULL REFERENCES rolls(id),
            filename TEXT NOT NULL, path TEXT NOT NULL, position INTEGER NOT NULL,
            UNIQUE(roll_id, filename)
        );
    ''')
    return db


def font(size, bold=False):
    return ('Microsoft YaHei UI', size, 'bold' if bold else 'normal')


def pil_font(size):
    for filename in ('msyh.ttc', 'simhei.ttf', 'arial.ttf'):
        path = Path(os.environ.get('WINDIR', 'C:/Windows')) / 'Fonts' / filename
        if path.exists():
            return ImageFont.truetype(str(path), size)
    return ImageFont.load_default()


def export_sheet(roll, photos, destination, style):
    width, margin = 2400, 120
    columns = 6
    gap = 18
    cell_w = (width - margin * 2 - gap * (columns - 1)) // columns
    cell_h = 285
    rows = (len(photos) + columns - 1) // columns
    height = 290 + rows * (cell_h + 30) + 100
    dark = style == '接触印相'
    background = '#171a21' if dark else '#f7f7f5'
    foreground = '#f4f3ef' if dark else '#202737'
    page = Image.new('RGB', (width, height), background)
    draw = ImageDraw.Draw(page)
    draw.text((margin, 55), roll['name'], fill=foreground, font=pil_font(48))
    details = '  /  '.join(filter(None, [roll['stock'], roll['format'], roll['shot_date'], roll['camera']]))
    draw.text((margin, 135), details, fill='#a3a7b3' if dark else '#707b8e', font=pil_font(25))
    draw.line((margin, 205, width - margin, 205), fill='#454950' if dark else '#d9dce3', width=2)
    for index, photo in enumerate(photos):
        x = margin + (index % columns) * (cell_w + gap)
        y = 250 + (index // columns) * (cell_h + 30)
        draw.rounded_rectangle((x, y, x + cell_w, y + cell_h), radius=3, fill='#22252a' if dark else '#111318')
        top = 29 if not dark and roll['sprockets'] else 8
        bottom = 29 if not dark and roll['sprockets'] else 26
        try:
            with Image.open(photo['path']) as source:
                image = ImageOps.exif_transpose(source).convert('RGB')
                image.thumbnail((cell_w - 12, cell_h - top - bottom), Image.Resampling.LANCZOS)
                page.paste(image, (x + (cell_w - image.width) // 2, y + top + (cell_h - top - bottom - image.height) // 2))
        except (OSError, ValueError):
            draw.text((x + 15, y + 80), '图片无法读取', fill='#eeeeee', font=pil_font(20))
        if not dark and roll['sprockets']:
            for hole in range(x + 12, x + cell_w - 15, 39):
                draw.rounded_rectangle((hole, y + 6, hole + 22, y + 19), radius=3, fill=background)
                draw.rounded_rectangle((hole, y + cell_h - 19, hole + 22, y + cell_h - 6), radius=3, fill=background)
        draw.text((x + 7, y + cell_h + 3), f'{index + 1:02d}', fill='#a6a8ae' if dark else '#687184', font=pil_font(19))
    page.save(destination, format='PNG', dpi=(300, 300))


class FilmStack(tk.Tk):
    def __init__(self):
        super().__init__()
        self.title(f'{PRODUCT_NAME} · 胶片档案')
        self.geometry('1280x820')
        self.minsize(1000, 680)
        self.configure(bg=BACKGROUND)
        self.db = open_database()
        self.db.row_factory = sqlite3.Row
        self.selected_id = None
        self.images = []
        self.query = tk.StringVar()
        self.query.trace_add('write', lambda *_: self.refresh())
        self.build()
        self.refresh()
        self.protocol('WM_DELETE_WINDOW', self.close)

    def button(self, parent, text, command, primary=False):
        return tk.Button(parent, text=text, command=command, relief='flat', bd=0,
                         bg=ACCENT if primary else '#edf0f7', fg='white' if primary else INK,
                         activebackground='#5458d8', activeforeground='white',
                         font=font(10, primary), padx=18, pady=9, cursor='hand2')

    def build(self):
        header = tk.Frame(self, bg='#ffffff', height=72)
        header.pack(fill='x')
        header.pack_propagate(False)
        tk.Label(header, text=f'◧  {PRODUCT_NAME}', bg='white', fg=INK, font=font(18, True)).pack(side='left', padx=28)
        tk.Label(header, text='胶片档案', bg='white', fg=MUTED, font=font(10)).pack(side='left', padx=12)
        self.button(header, '＋  新建胶卷', self.new_roll, True).pack(side='right', padx=28, pady=12)

        body = tk.Frame(self, bg=BACKGROUND)
        body.pack(fill='both', expand=True, padx=30, pady=25)
        top = tk.Frame(body, bg=BACKGROUND)
        top.pack(fill='x', pady=(0, 20))
        tk.Label(top, text='你的胶片档案', bg=BACKGROUND, fg=INK, font=font(22, True)).pack(side='left')
        tk.Entry(top, textvariable=self.query, relief='flat', bg='white', fg=INK, font=font(11), width=30).pack(side='right', ipady=10, ipadx=12)
        tk.Label(top, text='搜索胶卷、相机或地点', bg=BACKGROUND, fg=MUTED, font=font(9)).pack(side='right', padx=12)
        content = tk.Frame(body, bg=BACKGROUND)
        content.pack(fill='both', expand=True)
        left = tk.Frame(content, bg='white', padx=18, pady=18)
        left.pack(side='left', fill='both', expand=True, padx=(0, 16))
        tk.Label(left, text='所有胶卷', bg='white', fg=INK, font=font(14, True)).pack(anchor='w', pady=(0, 15))
        self.roll_list = tk.Listbox(left, bd=0, highlightthickness=0, activestyle='none', selectbackground='#e9eaff', selectforeground=INK, fg=INK, font=font(11), height=10)
        self.roll_list.pack(fill='both', expand=True)
        self.roll_list.bind('<<ListboxSelect>>', self.select_roll)
        self.count = tk.Label(left, text='', bg='white', fg=MUTED, font=font(9))
        self.count.pack(anchor='w', pady=(10, 0))
        self.right = tk.Frame(content, bg='white', width=430, padx=22, pady=20)
        self.right.pack(side='right', fill='both')
        self.right.pack_propagate(False)

    def refresh(self):
        term = '%' + self.query.get().strip() + '%'
        self.rolls = self.db.execute('''SELECT r.*, (SELECT COUNT(*) FROM photos p WHERE p.roll_id=r.id) AS count
            FROM rolls r WHERE name LIKE ? OR stock LIKE ? OR camera LIKE ? OR location LIKE ?
            ORDER BY created_at DESC''', (term,) * 4).fetchall()
        self.roll_list.delete(0, 'end')
        for roll in self.rolls:
            self.roll_list.insert('end', f"  {roll['name']}    ·    {roll['stock']}    ·    {roll['count']} 张")
        self.count.config(text=f'{len(self.rolls)} 卷胶片  ·  本地保存')
        if self.selected_id not in [r['id'] for r in self.rolls]:
            self.selected_id = self.rolls[0]['id'] if self.rolls else None
        if self.selected_id:
            idx = next(i for i, r in enumerate(self.rolls) if r['id'] == self.selected_id)
            self.roll_list.selection_set(idx)
        self.show_roll()

    def select_roll(self, _event):
        selection = self.roll_list.curselection()
        if selection:
            self.selected_id = self.rolls[selection[0]]['id']
            self.show_roll()

    def photos(self):
        return self.db.execute('SELECT * FROM photos WHERE roll_id=? ORDER BY position, filename', (self.selected_id,)).fetchall()

    def show_roll(self):
        for child in self.right.winfo_children():
            child.destroy()
        self.images = []
        if not self.selected_id:
            tk.Label(self.right, text='从第一卷开始', bg='white', fg=INK, font=font(17, True)).pack(pady=(100, 12))
            tk.Label(self.right, text='记录胶卷，整理每一次拍摄。', bg='white', fg=MUTED, font=font(10)).pack()
            self.button(self.right, '新建胶卷', self.new_roll, True).pack(pady=24)
            return
        roll = self.db.execute('SELECT * FROM rolls WHERE id=?', (self.selected_id,)).fetchone()
        photos = self.photos()
        tk.Label(self.right, text='当前胶卷', bg='white', fg=MUTED, font=font(10)).pack(anchor='w')
        tk.Label(self.right, text=roll['name'], bg='white', fg=INK, font=font(19, True), wraplength=375, justify='left').pack(anchor='w', pady=(8, 4))
        tk.Label(self.right, text='  ·  '.join(filter(None, [roll['stock'], roll['format'], roll['location']])), bg='white', fg=MUTED, font=font(10), wraplength=370).pack(anchor='w')
        cover = next((p for p in photos if p['id'] == roll['cover_id']), photos[0] if photos else None)
        canvas = tk.Label(self.right, bg='#eef0f7', fg=MUTED, text='等待导入成片', font=font(11), height=9)
        canvas.pack(fill='x', pady=16)
        if cover:
            try:
                with Image.open(cover['path']) as source:
                    image = ImageOps.exif_transpose(source).convert('RGB')
                    image.thumbnail((365, 190), Image.Resampling.LANCZOS)
                self.images.append(ImageTk.PhotoImage(image))
                canvas.config(image=self.images[-1], text='', height=190)
            except OSError:
                canvas.config(text='封面无法读取')
        info = '  ·  '.join(filter(None, [roll['camera'], roll['lens'], roll['shot_date']])) or '拍摄信息尚未填写'
        tk.Label(self.right, text=info, bg='white', fg=MUTED, font=font(10), wraplength=360).pack(anchor='w')
        actions = tk.Frame(self.right, bg='white')
        actions.pack(fill='x', pady=15)
        self.button(actions, '导入照片', self.import_photos, True).pack(side='left', padx=(0, 8))
        self.button(actions, '编辑档案', lambda: self.new_roll(roll)).pack(side='left')
        tk.Label(self.right, text=f'整卷索引  ·  {len(photos)} 张', bg='white', fg=INK, font=font(12, True)).pack(anchor='w', pady=(8, 8))
        tk.Label(self.right, text='按文件名自然排序  ·  双击照片设为封面', bg='white', fg=MUTED, font=font(9)).pack(anchor='w')
        grid_frame = tk.Frame(self.right, bg='white')
        grid_frame.pack(fill='both', expand=True, pady=8)
        for i, photo in enumerate(photos[:24]):
            try:
                with Image.open(photo['path']) as source:
                    img = ImageOps.fit(ImageOps.exif_transpose(source).convert('RGB'), (52, 42))
                self.images.append(ImageTk.PhotoImage(img))
                label = tk.Label(grid_frame, image=self.images[-1], bg='white', cursor='hand2')
                label.grid(row=i // 6, column=i % 6, padx=3, pady=3)
                label.bind('<Double-Button-1>', lambda _e, p=photo: self.set_cover(p['id']))
            except OSError:
                tk.Label(grid_frame, text='!', width=6, bg='#eee').grid(row=i // 6, column=i % 6)
        if len(photos) > 24:
            tk.Label(grid_frame, text=f'还有 {len(photos) - 24} 张会包含在导出中', bg='white', fg=MUTED, font=font(9)).grid(row=4, column=0, columnspan=6)
        if photos:
            self.button(self.right, '导出索引图', self.export, True).pack(fill='x', pady=(6, 0))

    def set_cover(self, photo_id):
        self.db.execute('UPDATE rolls SET cover_id=? WHERE id=?', (photo_id, self.selected_id))
        self.db.commit()
        self.show_roll()

    def new_roll(self, roll=None):
        dialog = tk.Toplevel(self)
        dialog.title('编辑胶卷' if roll else '新建胶卷')
        dialog.geometry('620x700')
        dialog.configure(bg='white')
        dialog.transient(self)
        dialog.grab_set()
        tk.Label(dialog, text='编辑胶卷' if roll else '记录新的一卷', bg='white', fg=INK, font=font(20, True)).pack(anchor='w', padx=32, pady=(24, 4))
        tk.Label(dialog, text='记录胶卷、拍摄和冲扫信息，随时可以补充。', bg='white', fg=MUTED, font=font(10)).pack(anchor='w', padx=32, pady=(0, 12))
        fields = [('name', '卷名 *'), ('stock', '胶卷型号 *'), ('format', '画幅'), ('camera', '相机'), ('lens', '镜头'), ('location', '地点'), ('shot_date', '拍摄日期'), ('lab', '冲扫店'), ('process', '冲扫工艺'), ('notes', '备注')]
        values = {}
        form = tk.Frame(dialog, bg='white')
        form.pack(fill='both', expand=True, padx=32)
        for index, (key, label) in enumerate(fields):
            row, col = divmod(index, 2)
            block = tk.Frame(form, bg='white')
            block.grid(row=row, column=col, sticky='ew', padx=(0, 16), pady=7)
            tk.Label(block, text=label, bg='white', fg=INK, font=font(10)).pack(anchor='w')
            value = tk.StringVar(value=(roll[key] or '') if roll else ('135 全画幅' if key == 'format' else ''))
            values[key] = value
            tk.Entry(block, textvariable=value, font=font(11), bg='#f5f6fa', relief='flat').pack(fill='x', ipady=8, pady=(5, 0))
        form.columnconfigure(0, weight=1)
        form.columnconfigure(1, weight=1)
        sprockets = tk.BooleanVar(value=bool(roll['sprockets']) if roll else True)
        tk.Checkbutton(form, text='索引图显示胶片齿孔', variable=sprockets, bg='white', fg=INK, font=font(10)).grid(row=5, column=0, sticky='w', pady=12)

        def save():
            data = {key: value.get().strip() for key, value in values.items()}
            if not data['name'] or not data['stock']:
                messagebox.showwarning('请填写信息', '请填写卷名和胶卷型号。', parent=dialog)
                return
            params = [data[key] for key, _ in fields] + [int(sprockets.get())]
            if roll:
                self.db.execute('UPDATE rolls SET name=?, stock=?, format=?, camera=?, lens=?, location=?, shot_date=?, lab=?, process=?, notes=?, sprockets=? WHERE id=?', params + [roll['id']])
                self.selected_id = roll['id']
            else:
                self.selected_id = str(uuid.uuid4())
                self.db.execute('INSERT INTO rolls (name,stock,format,camera,lens,location,shot_date,lab,process,notes,sprockets,id,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)', params + [self.selected_id, datetime.now().isoformat()])
            self.db.commit()
            dialog.destroy()
            self.refresh()
        self.button(dialog, '保存胶卷', save, True).pack(anchor='e', padx=32, pady=22)

    def import_photos(self):
        paths = filedialog.askopenfilenames(parent=self, title='选择这一卷的成片', filetypes=[('图片', '*.jpg *.jpeg *.png *.tif *.tiff *.webp *.bmp'), ('所有文件', '*.*')])
        if not paths:
            return
        import re
        def natural(path):
            return [int(part) if part.isdigit() else part.casefold() for part in re.split(r'(\d+)', Path(path).name)]
        existing = {p['filename'].casefold() for p in self.photos()}
        position = max((p['position'] for p in self.photos()), default=-1) + 1
        folder = PHOTO_DIR / self.selected_id
        folder.mkdir(parents=True, exist_ok=True)
        imported = 0
        errors = []
        for source in sorted(paths, key=natural):
            src = Path(source)
            if src.suffix.lower() not in SUPPORTED or src.name.casefold() in existing:
                errors.append(f'{src.name}（格式不支持或文件名重复）')
                continue
            photo_id = str(uuid.uuid4())
            dest = folder / (photo_id + src.suffix.lower())
            try:
                with Image.open(src) as image:
                    image.verify()
                shutil.copy2(src, dest)
                self.db.execute('INSERT INTO photos (id,roll_id,filename,path,position) VALUES (?,?,?,?,?)', (photo_id, self.selected_id, src.name, str(dest), position))
                self.db.commit()
                position += 1
                imported += 1
                existing.add(src.name.casefold())
            except (OSError, ValueError, sqlite3.Error) as exc:
                dest.unlink(missing_ok=True)
                self.db.rollback()
                errors.append(f'{src.name}（{exc}）')
        ordered = sorted(self.photos(), key=lambda photo: natural(photo['filename']))
        self.db.executemany('UPDATE photos SET position=? WHERE id=?', [(index, photo['id']) for index, photo in enumerate(ordered)])
        self.db.commit()
        self.refresh()
        text = f'已导入 {imported} 张。'
        if errors:
            text += '\n\n未导入：\n' + '\n'.join(errors[:10])
            if len(errors) > 10:
                text += f'\n另有 {len(errors) - 10} 项'
        messagebox.showinfo('导入完成', text, parent=self)

    def export(self):
        roll = self.db.execute('SELECT * FROM rolls WHERE id=?', (self.selected_id,)).fetchone()
        photos = self.photos()
        if not photos:
            return
        dialog = tk.Toplevel(self)
        dialog.title('导出索引图')
        dialog.geometry('420x245')
        dialog.configure(bg='white')
        dialog.transient(self)
        dialog.grab_set()
        tk.Label(dialog, text='导出整卷索引图', bg='white', fg=INK, font=font(16, True)).pack(anchor='w', padx=24, pady=(22, 5))
        tk.Label(dialog, text=f'{roll["name"]}  ·  {len(photos)} 张', bg='white', fg=MUTED, font=font(10)).pack(anchor='w', padx=24)
        style = tk.StringVar(value='胶片条')
        choices = tk.Frame(dialog, bg='white')
        choices.pack(anchor='w', padx=24, pady=15)
        for name in ('胶片条', '接触印相'):
            tk.Radiobutton(choices, text=name, value=name, variable=style, bg='white', fg=INK, font=font(10)).pack(side='left', padx=(0, 18))
        def save():
            path = filedialog.asksaveasfilename(parent=dialog, title='保存索引图', defaultextension='.png', filetypes=[('PNG 图片', '*.png')], initialfile=f'{PRODUCT_NAME}-index.png')
            if not path:
                return
            try:
                export_sheet(roll, photos, path, style.get())
            except (OSError, ValueError, MemoryError) as exc:
                messagebox.showerror('导出失败', str(exc), parent=dialog)
                return
            dialog.destroy()
            messagebox.showinfo('导出完成', f'索引图已保存到\n{path}', parent=self)
        self.button(dialog, '保存 PNG', save, True).pack(anchor='e', padx=24, pady=8)

    def close(self):
        self.db.close()
        self.destroy()


if __name__ == '__main__':
    FilmStack().mainloop()
