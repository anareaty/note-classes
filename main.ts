import { App, Editor, MarkdownView, SuggestModal, Modal, Notice, Plugin, PluginSettingTab, Setting, TFile } from 'obsidian';

// Remember to rename these classes and interfaces!

interface NoteClassesSettings {
	folder: string;
	property: string;
	ignore: string[]
}

const DEFAULT_SETTINGS: NoteClassesSettings = {
	folder: '',
	property: "class",
	ignore: ["cssclasses", "aliases", "tags"]
}

export default class NoteClasses extends Plugin {
	settings: NoteClassesSettings;

	async onload() {
		await this.loadSettings();

		
		// ВЫбрать класс текущей заметки

        this.addCommand({
            id: "select-class",
            name: "Выбрать класс",
            callback: async () => {
                await this.selectClass()
            }
        })


        // Обновить класс текущей заметки

        this.addCommand({
            id: "update-class",
            name: "Обновить класс",
            callback: async () => {
                await this.updateClassForActiveFile()
            }
        })


        // Обновить классы всех заметок

        this.addCommand({
            id: "update-all-classes",
            name: "Обновить все классы",
            callback: async () => {
                await this.updateAllClasses()
            }
        })


        // Разложить классы по папкам


        this.addCommand({
            id: "move-classes-to-folders",
            name: "Разложить классы по папкам",
            callback: async () => {
                await this.moveClassesToFolders()
            }
        })







		// This adds a complex command that can check whether the current state of the app allows execution of the command
		this.addCommand({
			id: 'open-sample-modal-complex',
			name: 'Open sample modal (complex)',
			checkCallback: (checking: boolean) => {
				// Conditions to check
				const markdownView = this.app.workspace.getActiveViewOfType(MarkdownView);
				if (markdownView) {
					// If checking is true, we're simply "checking" if the command can be run.
					// If checking is false, then we want to actually perform the operation.
					if (!checking) {
						
					}

					// This command will only show up in Command Palette when the check function returns true
					return true;
				}
			}
		});

		
		this.addSettingTab(new SampleSettingTab(this.app, this));

		
	}

	onunload() {

	}



	async setClassForFile (file: TFile, classFile: TFile, classLinkObject?: any) {

		let classPropName = this.settings.property || DEFAULT_SETTINGS.property
        let excludeFromDelete = this.settings.ignore
		excludeFromDelete.push(classPropName)

        let classFm = this.app.metadataCache.getFileCache(classFile)?.frontmatter
        let ignored = classFm?.["ignore properties"]

        if (ignored) {
            excludeFromDelete = excludeFromDelete.concat(ignored)
        }

        await this.app.fileManager.processFrontMatter(file, fm => {

            // Добавляю дату, если её нет

            // Добавить ссылку на класс

            if (classLinkObject) {
                fm[classPropName] = classLinkObject.original
            }
            
            // Добавляю к файлу свойства класса

            for (let prop in classFm) {
                if (prop == "class folder") continue
                if (prop == "ignore properties") continue
                if (prop == "display class name") continue
                
                    if (Array.isArray(classFm[prop]) && Array.isArray(fm[prop])) {
                        fm[prop] = new Set(classFm[prop].concat(fm[prop]))
                    } else if (fm[prop] === undefined || (fm[prop] !== true && classFm[prop] != null)) {
						let value = classFm[prop]

						if (value && typeof value == "string" && value.startsWith("{{date:")) {
							value = value.replace("{{date:", "").replace("}}", "").trim()
							if (value.endsWith("|false") && fm[prop]) {
								value = fm[prop]
							} else {
								let format = value.replace("|false", "")
								value = window.moment().format(format)
							}
							
						}
						
                        fm[prop] = value
                    }
                
            }

            // Удаляю из файла свойства, которые не относятся к классу
            for (let prop in fm) {
                if (classFm && classFm[prop] === undefined && !excludeFromDelete.find(p => p == prop)) {
                    delete fm[prop]
                }
            }
        })
    }


    async selectClass() {

        let classesFolder = this.settings.folder
		if (classesFolder == "") classesFolder = "/"
        let classesFiles = this.app.vault.getFiles()
            .filter(f => f.parent?.path == classesFolder)
            .sort((a, b) => {
                if (a.basename > b.basename) return 1
                if (a.basename < b.basename) return -1
                return 0
            })

        let classes: any = {}
        let classesNames = []

        for (let file of classesFiles) {
            let cache = this.app.metadataCache.getFileCache(file)
            let name = cache?.frontmatter?.["display class name"] || file.basename
            let original = this.app.fileManager.generateMarkdownLink(file, "", "", name)
            classes[name] = {
                displayText: name, 
                link: file.path,
                original
            }
            classesNames.push(name)
        }

		new SelectClassModal(this.app, this, classesNames, classes).open()
    }

	async updateClassForFile(file: TFile) {
		let classPropName = this.settings.property || DEFAULT_SETTINGS.property
        let cache = this.app.metadataCache.getFileCache(file)

        if (cache && cache.frontmatter && cache.frontmatter[classPropName]) {
            let classProp = cache.frontmatter[classPropName]
            let strippedClassLink = classProp.replace("[[", "").replace("]]", "").replace(/(.*?)(\|.*)/, "$1")
            let classFile = this.app.metadataCache.getFirstLinkpathDest(strippedClassLink, "")
            if (classFile && file != classFile) {
                await this.setClassForFile(file, classFile)
            }
        }
    }

    async updateClassForActiveFile() {
        let file = this.app.workspace.getActiveFile()
		if (file instanceof TFile) {
			await this.updateClassForFile(file)
		}
    }

	async updateAllClasses() {
        let files = this.app.vault.getMarkdownFiles()
        for (let file of files) {
            this.updateClassForFile(file)
        }
    }


	async moveClassesToFolders() {
		let classPropName = this.settings.property || DEFAULT_SETTINGS.property
        let files = this.app.vault.getMarkdownFiles()

        for (let file of files) {
            let cache = this.app.metadataCache.getFileCache(file)

            if (cache && cache.frontmatter && cache.frontmatter[classPropName]) {
                let classProp = cache.frontmatter[classPropName]
                let strippedClassLink = classProp.replace("[[", "").replace("]]", "").replace(/(.*?)(\|.*)/, "$1")
                let classFile = this.app.metadataCache.getFirstLinkpathDest(strippedClassLink, "")
                if (classFile && file != classFile) {
                    let classFm = this.app.metadataCache.getFileCache(classFile)?.frontmatter
                    let classFolder = classFm?.["class folder"]

                    if (classFolder) {
                        let patternMatch = classFolder.match(/({{)(.*?)(}})/msgi)
                        if (patternMatch) {
                            for (let pattern of patternMatch) {
                                let patternString = ""
                                let patternProp = pattern.replace("{{", "").replace("}}", "")
                                let patternValue
                                let dateMatch = patternProp.match(/^(.*?)(\|date:)(.*?)$/)

                                if (dateMatch) {
                                    patternProp = dateMatch[1]
                                    let format = dateMatch[3]
                                    patternValue = cache.frontmatter[patternProp]
                                    let date = window.moment(patternValue)

                                    if (date) {
                                        patternString = date.format(format)
                                    }

                                } else {
                                    patternValue = cache.frontmatter[patternProp]
                               
                                    if (patternValue && patternValue.startsWith("[[")) {
                                        let strippedPatternLink = patternValue.replace("[[", "").replace("]]", "").replace(/(.*?)(\|.*)/, "$1")
                                        let patternFile = this.app.metadataCache.getFirstLinkpathDest(strippedPatternLink, "")
                                        if (patternFile && patternFile.parent) {
                                            patternString = patternFile.parent.path
                                        }
                                    } else if (typeof patternValue == "string") {
                                        patternString = patternValue
                                    }
                                }

                                if (patternString == "") {
                                    classFolder = null
                                } else {
                                    classFolder = classFolder.replace(pattern, patternString)
                                }
                            }
                        }
                    }

                    if (classFolder  && file.parent && file.parent.path != classFolder) {
                        let checkFolder = this.app.vault.getAbstractFileByPath(classFolder)
                        if (!checkFolder) {
                            await this.app.vault.createFolder(classFolder)
                        }
                        let newPath = classFolder + "/" + file.name
                        this.app.vault.rename(file, newPath)
                    }
                }
            }
        }
        new Notice("Все файлы с классами разложены по папкам.")
    }






    









	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}
}



class SampleSettingTab extends PluginSettingTab {
	plugin: NoteClasses;

	constructor(app: App, plugin: NoteClasses) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const {containerEl} = this;

		containerEl.empty();

		containerEl.classList.add("note-classes-settings")

		new Setting(containerEl)
			.setName('Class property name')
			.addText(text => text	
				.setValue(this.plugin.settings.property)
				.onChange(async (value) => {
					this.plugin.settings.property = value;
					await this.plugin.saveSettings();
				}));


		new Setting(containerEl)
			.setName('Class templates folder')
			.addText(text => text	
				.setValue(this.plugin.settings.folder)
				.onChange(async (value) => {
					this.plugin.settings.folder = value;
					await this.plugin.saveSettings();
				}));


		new Setting(containerEl)
			.setName('Ignored properties')
			.setDesc('List of the properties that will not be deleted from note when class is updated. Write one in a line.')
			.addTextArea(text => {
				let valueText = ""
				for (let prop of this.plugin.settings.ignore) {
					valueText = valueText + prop + "\n"
				}
				text	
				.setValue(valueText)
				.onChange(async (value) => {
					this.plugin.settings.ignore = value.trim().split("\n");
					await this.plugin.saveSettings();
				})});
	}
}


class SelectClassModal extends SuggestModal<string> {
	plugin: NoteClasses
	classesNames: any[]
	classes: any[]

	constructor(app: App, plugin: NoteClasses, classesNames: any[], classes: any[]) {
	  super(app);
	  this.plugin = plugin;
	  this.classesNames = classesNames
	  this.classes = classes
	}

  getSuggestions(query: string): string[] {
	return this.classesNames
  }


  async renderSuggestion(name: any, el: HTMLElement) {
	el.append(name)
  }

  onChooseSuggestion(className: any, evt: MouseEvent | KeyboardEvent) {
	let classLinkObject = this.classes[className]
	let currentFile = this.app.workspace.getActiveFile()

	if (currentFile) {
		this.addClassToFile(currentFile, classLinkObject)
	}
  }

  addClassToFile = async (file: TFile, classLinkObject: any) => {
	let classLink = classLinkObject.link
	let classFile = this.app.metadataCache.getFirstLinkpathDest(classLink, "")
	if (classFile instanceof TFile) {
		this.plugin.setClassForFile(file, classFile, classLinkObject)
	}
	
  }
}
